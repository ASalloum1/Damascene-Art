<?php

namespace Tests\Feature\Auth;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Auth\Events\Login;
use Illuminate\Database\Events\TransactionRolledBack;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as OutgoingRequest;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\GoogleSignInSteps;
use Tests\TestCase;

class PortalSqliteConcurrencyTest extends TestCase
{
    use CreatesPortalFixtures;
    use GoogleSignInSteps;

    private string $database;

    protected function setUp(): void
    {
        parent::setUp();
        $this->database = tempnam(sys_get_temp_dir(), 'portal-sqlite-');
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => $this->database,
            'session.connection' => null]);
        DB::purge('sqlite');
        Artisan::call('migrate', ['--force' => true]);
        DB::statement('PRAGMA busy_timeout = 50');
    }

    public function test_waiting_login_retries_only_writer_admission(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->bootstrapCustomerCsrf();
        $events = 0;
        Event::listen(Login::class, function () use (&$events): void {
            $events++;
        });
        [$process, $pipes] = $this->holdWriter(180000);
        try {
            $response = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123']);
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $response->assertOk()->assertHeader('X-RateLimit-Remaining', '9')
            ->assertCookie('damascene_customer_session')->assertCookie('XSRF-CUSTOMER');
        $this->assertCount(2, $response->headers->getCookies());
        $this->assertSame(1, $events);
        $this->assertDatabaseCount('sessions', 1);
        $this->assertDatabaseHas('sessions', ['user_id' => $user->id, 'scope' => 'customer']);
    }

    public function test_login_fails_closed_after_writer_admission_exhaustion(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->bootstrapCustomerCsrf();
        $events = 0;
        Event::listen(Login::class, function () use (&$events): void {
            $events++;
        });
        [$process, $pipes] = $this->holdWriter(900000);
        try {
            $response = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123']);
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $response->assertStatus(503)->assertHeader('Retry-After')->assertCookieMissing('damascene_customer_session')->assertCookieMissing('XSRF-CUSTOMER');
        $this->assertSame(0, $events);
        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
    }

    public function test_login_rechecks_password_after_a_waiting_reset(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->bootstrapCustomerCsrf();
        [$process, $pipes] = $this->holdWriter(null, $user->id, Hash::make('newpassword123'));
        // The reset commits once the login is turned away by its lock, so its commit time (disk sync) cannot outlast the login's retries.
        $rollbacks = 0;
        $waited = false;
        Event::listen(TransactionRolledBack::class, function () use (&$rollbacks, &$waited, $pipes): void {
            if (++$rollbacks === 1) {
                fwrite($pipes[0], "commit\n");
                fflush($pipes[0]);
                $waited = fgets($pipes[1]) === "committed\n";
            }
        });
        try {
            $response = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123']);
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $this->assertTrue($waited, 'The login did not wait for the password reset.');
        $this->assertSame(401, $response->getStatusCode(), "Transaction rollbacks during the login: {$rollbacks}.");
        $response->assertCookieMissing('damascene_customer_session');
        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
    }

    public function test_concurrent_logins_cannot_both_consume_one_guest_cookie(): void
    {
        $first = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        $second = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $first->id]);
        Customer::create(['user_id' => $second->id]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie')->assertNoContent();
        $session = $bootstrap->getCookie('damascene_customer_session', false)->getValue();
        $xsrf = $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue();
        $children = [];
        foreach ([$first, $second] as $user) {
            $children[] = $this->requestFromAnotherProcess('/api/customers/login', ['email' => $user->email, 'password' => 'password123'],
                ['damascene_customer_session' => $session], $xsrf);
        }
        foreach ($children as [, $pipes]) {
            fwrite($pipes[0], "go\n");
            fflush($pipes[0]);
        }
        $results = [];
        foreach ($children as [$process, $pipes]) {
            $results[] = json_decode(fgets($pipes[1]), true, flags: JSON_THROW_ON_ERROR);
            foreach ($pipes as $pipe) {
                fclose($pipe);
            }
            $this->assertSame(0, proc_close($process));
        }
        usort($results, fn ($a, $b) => $a['status'] <=> $b['status']);
        $this->assertSame(200, $results[0]['status'], json_encode($results));
        $this->assertContains($results[1]['status'], [409, 419]);
        $this->assertSame(2, $results[0]['cookies']);
        $this->assertSame(0, $results[1]['cookies']);
        $this->assertSame(1, DB::table('sessions')->whereNotNull('user_id')->count());
    }

    /** The page is answered before SQLite refuses its only write, the session's renewal, so only that is repeated. */
    public function test_a_page_waits_for_another_writer_and_does_its_work_once(): void
    {
        config(['services.scene.url' => 'http://scene.internal', 'services.scene.api_key' => 'test-key']);
        Http::fake(['scene.internal/*' => Http::response(['themes' => [['id' => 'majlis', 'name_en' => 'Majlis', 'name_ar' => 'مجلس']]])]);
        $this->signedInCustomer();
        DB::table('sessions')->update(['remembered' => true]);
        $this->travel(2)->hours();
        [$process, $pipes] = $this->holdWriter(null);
        $rollbacks = $this->commitAtTheFirstRollback($pipes);
        try {
            $response = $this->getJson('/api/customers/scene/themes');
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $this->assertSame(1, $rollbacks(), 'SQLite did not refuse the renewal.');
        $response->assertOk()->assertJsonPath('themes.0.id', 'majlis')->assertHeader('X-RateLimit-Remaining', '29')
            ->assertCookie('damascene_customer_session')->assertCookie('XSRF-CUSTOMER');
        $this->assertCount(2, $response->headers->getCookies());
        Http::assertSentCount(1);
        $this->assertDatabaseHas('sessions', ['last_activity' => now()->timestamp, 'expires_at' => now()->addDays(30)]);
    }

    /** #404: pusher-js asks for a live channel once, so a refused one left the staff page without live notices. */
    public function test_a_live_channel_of_staff_waits_for_another_writer(): void
    {
        config(['broadcasting.default' => 'reverb', 'broadcasting.connections.reverb.key' => 'key',
            'broadcasting.connections.reverb.secret' => 'secret', 'broadcasting.connections.reverb.app_id' => 'app']);
        require base_path('routes/channels.php');
        $manager = $this->createStoreManagerWithStore()[0];
        $this->signInPortal($manager);
        $key = $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
        $this->assertNotEmpty($key);
        [$process, $pipes] = $this->holdWriter(null);
        $rollbacks = $this->commitAtTheFirstRollback($pipes);
        try {
            $response = $this->postJson('/api/staff/broadcasting/auth', ['socket_id' => '12.34', 'channel_name' => "private-App.Models.User.{$manager->id}.{$key}"]);
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $this->assertSame(1, $rollbacks(), 'SQLite did not refuse the renewal.');
        $response->assertOk()->assertJsonStructure(['auth']);
    }

    public function test_a_page_is_refused_when_the_other_writer_does_not_finish(): void
    {
        $this->signedInCustomer();
        $before = DB::table('sessions')->first();
        $this->travel(2)->hours();
        [$process, $pipes] = $this->holdWriter(null);
        try {
            $response = $this->getJson('/api/customers/orders');
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $response->assertStatus(503)->assertHeader('Retry-After');
        $this->assertSame([], $response->headers->getCookies());
        $this->assertEquals($before, DB::table('sessions')->first());
    }

    public function test_a_page_is_refused_when_its_session_ends_while_it_waits(): void
    {
        $user = $this->signedInCustomer();
        $before = DB::table('sessions')->first();
        $this->travel(2)->hours();
        [$process, $pipes] = $this->holdWriter(null, $user->id, Hash::make('newpassword123'));
        $rollbacks = $this->commitAtTheFirstRollback($pipes);
        try {
            $response = $this->getJson('/api/customers/orders');
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $this->assertSame(1, $rollbacks(), 'SQLite did not refuse the renewal.');
        $response->assertUnauthorized()->assertExactJson(['message' => 'Unauthenticated.']);
        $this->assertSame([], $response->headers->getCookies());
        $this->assertEquals($before, DB::table('sessions')->first());
    }

    #[TestWith([false])]
    #[TestWith([true])]
    public function test_a_first_visit_waits_for_another_writer(bool $signedIn): void
    {
        $signedIn ? $this->signedInCustomer() : $this->withHeader('Origin', 'http://localhost')->withCredentials();
        [$process, $pipes] = $this->holdWriter(null);
        $rollbacks = $this->commitAtTheFirstRollback($pipes);
        try {
            $response = $this->get('/sanctum/customers/csrf-cookie');
        } finally {
            $this->finishWriter($process, $pipes);
        }
        $this->assertSame(1, $rollbacks(), 'SQLite did not refuse the visit.');
        $response->assertNoContent()->assertCookie('damascene_customer_session')->assertCookie('XSRF-CUSTOMER');
        $this->assertDatabaseCount('sessions', 1);
    }

    /** #390: what Google takes to answer is nobody else's problem. */
    public function test_a_sign_in_that_waits_for_google_does_not_hold_the_database(): void
    {
        $this->setUpGoogle();
        $product = $this->createLegacyProduct($this->createStoreManagerWithStore()[2], amount: 5);
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        [$google, $googlePipes, $address] = $this->holdGoogle(json_encode(['id_token' => self::idToken($this->googleCodes[$answer['code']]['claims'])]));
        [$browser, $token] = [$this->unencryptedCookies, $this->defaultHeaders['X-XSRF-TOKEN']];

        [$waiting, $waitingPipes] = $this->requestFromAnotherProcess('/api/customers/google/verify', $answer, $browser, $token, [
            'GOOGLE_CLIENT_ID' => 'test-client', 'GOOGLE_CLIENT_SECRET' => 'test-google-secret',
            'GOOGLE_TEST_SERVER' => $address, 'STOREFRONT_URL' => 'http://localhost',
        ]);
        fwrite($waitingPipes[0], "go\n");
        $this->assertSame("asked\n", fgets($googlePipes[1]), 'Google was not asked.');

        $this->signedInCustomer();
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])->assertCreated();

        fwrite($googlePipes[0], "answer\n");
        $this->assertSame(['status' => 200, 'cookies' => 0], json_decode(fgets($waitingPipes[1]), true));
        foreach ([[$waiting, $waitingPipes], [$google, $googlePipes]] as [$process, $pipes]) {
            $this->finishWriter($process, $pipes);
        }
        $this->unencryptedCookies = $browser;
        $this->withHeader('X-XSRF-TOKEN', $token);
        $this->openWithGoogle($answer['state'])->assertOk()->assertJsonPath('data.user.email', 'huda_haddad@gmail.com');
    }

    /** #392: nor is what its picture takes to arrive. */
    public function test_a_picture_that_waits_for_google_does_not_hold_the_database(): void
    {
        Storage::fake('public');
        $this->setUpGoogle();
        $product = $this->createLegacyProduct($this->createStoreManagerWithStore()[2], amount: 5);
        $this->signInWithGoogle(['picture' => 'https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c'])->assertOk();
        [$google, $googlePipes, $address] = $this->holdGoogle('not a picture');

        [$waiting, $waitingPipes] = $this->requestFromAnotherProcess('/api/customers/profile/photo/google', [], $this->unencryptedCookies, $this->defaultHeaders['X-XSRF-TOKEN'], [
            'GOOGLE_TEST_SERVER' => $address,
        ]);
        fwrite($waitingPipes[0], "go\n");
        $this->assertSame("asked\n", fgets($googlePipes[1]), 'Google was not asked.');

        $this->signedInCustomer();
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])->assertCreated();

        fwrite($googlePipes[0], "answer\n");
        $this->assertSame(200, json_decode(fgets($waitingPipes[1]), true)['status']);
        foreach ([[$waiting, $waitingPipes], [$google, $googlePipes]] as [$process, $pipes]) {
            $this->finishWriter($process, $pipes);
        }
    }

    /** Google gives its answer once, so another writer at that moment must not cost the customer the sign-in. */
    public function test_an_answer_from_google_waits_for_another_writer(): void
    {
        $this->setUpGoogle();
        $answer = $this->chooseGoogleAccount($this->startGoogle());
        $writers = [];
        Http::swap(new Factory);
        Http::fake([self::GOOGLE_TOKENS => function (OutgoingRequest $sent) use (&$writers): mixed {
            $writers[] = $this->holdWriter(180000);

            return $this->exchangeCode($sent);
        }]);
        $writers[] = $this->holdWriter(180000);
        try {
            $this->postJson('/api/customers/google/verify', $answer)->assertOk();
        } finally {
            foreach ($writers as [$process, $pipes]) {
                $this->finishWriter($process, $pipes);
            }
        }
        $this->assertCount(2, $writers);
        $this->openWithGoogle($answer['state'])->assertOk();
    }

    private function signedInCustomer(): User
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->signInPortal($user);

        return $user;
    }

    /** Google, which says "asked" when the request is there and answers when the test says so. */
    private function holdGoogle(string $answer): array
    {
        $response = var_export("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n".$answer, true);

        return $this->googleInAnotherProcess("echo \"asked\\n\"; fgets(STDIN); fwrite(\$connection, {$response});");
    }

    /** A second server process with its own connection. It is ready now, and sends the request after a line on its stdin. */
    private function requestFromAnotherProcess(string $path, array $data, array $cookies, string $xsrf, array $env = []): array
    {
        $script = <<<'PHP'
require 'vendor/autoload.php';
[, $database, $path, $data, $cookies, $xsrf, $env] = $argv;
$env = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $database, 'DB_URL' => '', 'DB_BUSY_TIMEOUT' => '50'] + json_decode($env, true);
foreach ($env as $name => $value) {
    putenv("$name=$value");
    $_ENV[$name] = $_SERVER[$name] = $value;
}
$app = require 'bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$kernel->bootstrap();
fwrite(STDOUT, "ready\n");
fgets(STDIN);
$request = Illuminate\Http\Request::create($path, 'POST', [], json_decode($cookies, true), [], [
    'HTTP_ORIGIN' => 'http://localhost', 'HTTP_ACCEPT' => 'application/json',
    'HTTP_X_XSRF_TOKEN' => $xsrf, 'CONTENT_TYPE' => 'application/json',
], $data);
$response = $kernel->handle($request);
fwrite(STDOUT, json_encode(['status' => $response->getStatusCode(), 'cookies' => count($response->headers->getCookies())])."\n");
$kernel->terminate($request, $response);
PHP;
        $process = proc_open([PHP_BINARY, '-r', $script, $this->database, $path, json_encode($data), json_encode($cookies), $xsrf, json_encode($env)], [
            0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w'],
        ], $pipes, base_path());
        $this->assertIsResource($process);
        $this->assertSame("ready\n", fgets($pipes[1]));

        return [$process, $pipes];
    }

    /** Lets the other writer finish once SQLite has turned the request away. Returns how often that happened. */
    private function commitAtTheFirstRollback(array $pipes): \Closure
    {
        $rollbacks = 0;
        Event::listen(TransactionRolledBack::class, function () use (&$rollbacks, $pipes): void {
            if (++$rollbacks === 1) {
                fwrite($pipes[0], "commit\n");
                fflush($pipes[0]);
                fgets($pipes[1]);
            }
        });

        return function () use (&$rollbacks): int {
            return $rollbacks;
        };
    }

    /** A null delay holds the lock until the test writes a line (or closes stdin). */
    private function holdWriter(?int $delay, ?int $userId = null, ?string $passwordHash = null): array
    {
        $script = <<<'PHP'
$db = new PDO('sqlite:'.$argv[1]);
$db->exec('PRAGMA busy_timeout = 50');
$db->exec('BEGIN IMMEDIATE');
if ($argv[3] !== '') {
    $stmt = $db->prepare('UPDATE users SET password = ?, session_version = session_version + 1 WHERE id = ?');
    $stmt->execute([$argv[4], $argv[3]]);
}
fwrite(STDOUT, "locked\n");
if ($argv[2] === '') {
    fgets(STDIN);
} else {
    usleep((int) $argv[2]);
}
$db->exec('COMMIT');
fwrite(STDOUT, "committed\n");
PHP;
        $process = proc_open([PHP_BINARY, '-r', $script, $this->database, (string) ($delay ?? ''), (string) ($userId ?? ''), $passwordHash ?? ''], [
            0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w'],
        ], $pipes);
        $this->assertIsResource($process);
        $this->assertSame("locked\n", fgets($pipes[1]));

        return [$process, $pipes];
    }

    private function finishWriter($process, array $pipes): void
    {
        fclose($pipes[0]);
        // Drain stdout until the holder exits, so its last write never hits a closed pipe.
        stream_get_contents($pipes[1]);
        fclose($pipes[1]);
        $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[2]);
        $this->assertSame(0, proc_close($process), $stderr);
    }
}

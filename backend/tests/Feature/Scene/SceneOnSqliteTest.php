<?php

namespace Tests\Feature\Scene;

use App\Http\Controllers\SceneController;
use App\Models\CustomerSceneEdit;
use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\Concerns\SendsRequestsFromProcesses;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/**
 * A picture takes the scene service up to three minutes and costs money. Real processes on a real SQLite file: nobody
 * waits for it, only a person who still may saves it, and one press asks for one picture (ADR 0054, ADR 0014).
 */
class SceneOnSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use SendsRequestsFromProcesses;
    use UsesSqliteFile {
        setUp as private setUpSqliteFile;
        tearDown as private tearDownSqliteFile;
    }

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    /** What a request waits for the database: shorter than in the shop, so that a test soon outlasts it. */
    private const BUSY_TIMEOUT = 250;

    private const AT_ONCE_MS = 1000;

    /** @var list<array{resource, array<int, resource>}> the processes of the test that runs */
    private array $processes = [];

    protected function setUp(): void
    {
        $this->setUpSqliteFile();
        config(['database.connections.sqlite.busy_timeout' => self::BUSY_TIMEOUT]);
        DB::purge('sqlite');
        foreach (['app/private', 'app/public', 'framework/views', 'logs'] as $folder) {
            mkdir("{$this->folder}/storage/{$folder}", 0777, true);
        }
        config(['filesystems.disks.local.root' => $this->folder.'/storage/app/private', 'filesystems.disks.public.root' => $this->folder.'/storage/app/public']);
        file_put_contents($this->folder.'/box.png', base64_decode(self::PNG_BASE64));
    }

    protected function tearDown(): void
    {
        foreach ($this->processes as [$process]) {
            if (is_resource($process)) {
                proc_terminate($process, SIGKILL);
            }
        }
        $this->tearDownSqliteFile();
    }

    /** @return array<string, array{string}> */
    public static function scenes(): array
    {
        return ['a customer' => ['customer'], 'a product of the admin' => ['admin'], 'a request of a branch' => ['branch']];
    }

    #[DataProvider('scenes')]
    public function test_nobody_waits_while_a_picture_is_drawn(string $who): void
    {
        $scene = $this->sceneOf($who);
        [$shopper, $cart] = $this->fillCart(email: 'shopper@example.com');
        $box = Product::query()->where('name', 'صندوق صدف')->sole();
        $seller = Store::query()->where('name', 'Main Store')->sole()->manager->user;
        $people = array_map($this->sessionOf(...), ['buys' => $shopper, 'sells' => $seller, 'looks' => User::query()->where('type', 'admin')->first() ?? $this->createAdmin()]);
        $service = $this->sceneService();
        $picture = $this->press($scene, $service);
        $this->assertSame("asked\n", fgets($service['pipes'][1]), 'The scene service was not asked.');

        $this->at($people['buys'], fn () => $this->postJson('/api/customers/checkout', $this->checkoutDetails($cart)), 201);
        $till = ['tab_id' => '0d3f7f0e-5a86-4a53-8a0e-2a2f2b1f6c01'];
        $this->at($people['sells'], fn () => $this->postJson('/api/store-manager/pos/draft/lease', $till));
        $till['revision'] = $this->at($people['sells'], fn () => $this->putJson('/api/store-manager/pos/draft/line', $till + ['revision' => 0, 'product_id' => $box->id, 'quantity' => 1]))->json('revision');
        $this->at($people['sells'], fn () => $this->postJson('/api/store-manager/pos/draft/review', $till));
        $this->at($people['sells'], fn () => $this->postJson('/api/store-manager/pos/draft/sale', $till + [
            'confirmation_key' => '0d3f7f0e-5a86-4a53-8a0e-2a2f2b1f6c02', 'prices' => [['product_id' => $box->id, 'unit_price' => '92.75']],
        ]), 201);
        $this->at($people['looks'], fn () => $this->getJson('/api/admin/dashboard'));

        fwrite($service['pipes'][0], "answer\n");
        $this->assertSame(200, $this->answerOf($picture)['status']);
        $this->assertSame(1, $scene['saved']());
        $this->assertCount(1, $this->pictures());
    }

    /** @return array<string, array{string, string, int}> */
    public static function endings(): array
    {
        $endings = [];
        foreach (self::scenes() as $name => [$who]) {
            $endings["{$name}, who signs out"] = [$who, 'signs out', 401];
            $endings["{$name}, whose account is closed"] = [$who, 'is closed', 401];
        }

        return $endings + ['a request that somebody answers meanwhile' => ['branch', 'is answered', 409]];
    }

    /** The right to save is checked again when the picture has come. */
    #[DataProvider('endings')]
    public function test_a_picture_is_not_saved_for_somebody_who_may_no_longer(string $who, string $ending, int $status): void
    {
        $scene = $this->sceneOf($who);
        $service = $this->sceneService();
        $picture = $this->press($scene, $service);
        $this->assertSame("asked\n", fgets($service['pipes'][1]), 'The scene service was not asked.');

        match ($ending) {
            'signs out' => $this->at($scene['session'], fn () => $this->postJson($who === 'customer' ? '/api/customers/logout' : '/api/staff/logout'), 204),
            'is closed' => User::query()->whereKey($scene['user']->id)->update(['status' => 'inactive']),
            'is answered' => ProductRequest::query()->update(['status' => 'rejected']),
        };
        fwrite($service['pipes'][0], "answer\n");

        $this->assertSame($status, $this->answerOf($picture)['status']);
        $this->assertSame(0, $scene['saved']());
        $this->assertSame([], $this->pictures(), 'A picture that nobody can open stayed on the disk.');
        if ($who === 'customer' && $ending === 'signs out') {
            $remaining = $this->answerOf($this->request('GET', '/api/customers/scene/customer-edits', $this->sessionOf($scene['user']), $service));
            $this->assertSame($remaining['body']['allowance']['daily_limit'], $remaining['body']['allowance']['remaining']);
        }
    }

    /** A real HTTP client goes away after upload, before the service has answered. */
    public function test_a_closed_tab_finds_the_picture_among_its_latest_and_spends_one(): void
    {
        $scene = $this->sceneOf('customer');
        $service = $this->sceneService();
        $env = $this->serverEnvironment($service);
        $socket = stream_socket_server('tcp://127.0.0.1:0');
        $address = stream_socket_get_name($socket, false);
        fclose($socket);
        $port = explode(':', $address)[1];
        // The CLI server needs the storage override in $_ENV so that it and the second process see the same disk.
        file_put_contents($this->folder.'/test.ini', "variables_order=EGPCS\n");
        $server = new Process(['node', 'tools/dev/serve-backend.mjs', '--port='.$port], base_path('..'), $env + [
            'PHP_INI_SCAN_DIR' => PATH_SEPARATOR.$this->folder,
            'APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $this->folder.'/store.sqlite',
            'DB_URL' => '', 'PHP_CLI_SERVER_WORKERS' => '1',
        ]);
        $server->start();
        try {
            $until = microtime(true) + 10;
            while (! ($tab = @stream_socket_client('tcp://'.$address))) {
                $this->assertTrue($server->isRunning() && microtime(true) < $until, 'The HTTP server did not start.');
                usleep(50000);
            }
            [$cookies, $token] = $scene['session'];
            $cookie = http_build_query($cookies, '', '; ', PHP_QUERY_RFC3986);
            $body = "--test\r\nContent-Disposition: form-data; name=\"source_type\"\r\n\r\nupload\r\n"
                ."--test\r\nContent-Disposition: form-data; name=\"prompt\"\r\n\r\nA courtyard\r\n"
                ."--test\r\nContent-Disposition: form-data; name=\"image\"; filename=\"box.png\"\r\nContent-Type: image/png\r\n\r\n"
                .base64_decode(self::PNG_BASE64)."\r\n--test--\r\n";
            fwrite($tab, "POST {$scene['path']} HTTP/1.1\r\nHost: localhost\r\nOrigin: http://localhost\r\nAccept: application/json\r\n"
                ."Cookie: $cookie\r\nX-XSRF-TOKEN: $token\r\nContent-Type: multipart/form-data; boundary=test\r\nContent-Length: ".strlen($body)."\r\n\r\n".$body);
            $read = [$service['pipes'][1], $tab];
            $none = null;
            $this->assertSame(1, stream_select($read, $none, $none, 10));
            $this->assertSame("asked\n", fgets(reset($read)));
            fclose($tab);
            fwrite($service['pipes'][0], "answer\n");
            $until = microtime(true) + 5;
            while (! $scene['saved']() && microtime(true) < $until) {
                usleep(50000);
            }
            $this->assertSame(1, $scene['saved']());
            $recent = $this->answerOf($this->request('GET', '/api/customers/scene/customer-edits', $scene['session'], $service));
            $this->assertSame(200, $recent['status']);
            $this->assertSame(['A courtyard'], array_column($recent['body']['edits'], 'prompt'));
            $this->assertSame(self::PNG_BASE64, base64_encode(file_get_contents($this->pictures()[0])));
            $day = $recent['body']['allowance'];
            $this->assertSame($day['daily_limit'] - 1, $day['remaining']);
        } finally {
            $server->stop();
        }
    }

    public function test_a_duplicate_at_the_last_place_cannot_release_another_pictures_place(): void
    {
        $scene = $this->sceneOf('customer');
        $service = $this->sceneService();
        $one = ['SCENE_CUSTOMER_EDIT_PER_DAY' => '1'];
        $first = $this->press($scene, $service, $one);
        $this->assertSame("asked\n", fgets($service['pipes'][1]));
        $this->assertSame(409, $this->answerOf($this->press($scene, $service, $one))['status']);
        $scene['data']['prompt'] = 'another';
        $this->assertSame(429, $this->answerOf($this->press($scene, $service, $one))['status']);
        fwrite($service['pipes'][0], "answer\n");
        $this->assertSame(200, $this->answerOf($first)['status']);
        $this->assertSame(429, $this->answerOf($this->press($scene, $service, $one))['status']);
        $this->assertSame(1, $scene['saved']());
    }

    /** A double press, or a second tab: the picture that is on its way is not paid for twice. */
    #[DataProvider('scenes')]
    public function test_the_same_press_twice_asks_for_one_picture(string $who): void
    {
        $scene = $this->sceneOf($who);
        $service = $this->sceneService();
        $twoADay = ['SCENE_CUSTOMER_EDIT_PER_DAY' => '2', 'SCENE_STAFF_PER_DAY' => '2'];
        $first = $this->press($scene, $service, $twoADay);
        $this->assertSame("asked\n", fgets($service['pipes'][1]), 'The scene service was not asked.');

        $second = $this->answerOf($this->press($scene, $service, $twoADay));
        $this->assertSame([409, 'scene.in_progress', SceneController::IN_PROGRESS_MESSAGE], [$second['status'], $second['body']['error_code'] ?? null, $second['body']['message'] ?? null]);
        fwrite($service['pipes'][0], "answer\n");
        $this->assertSame(200, $this->answerOf($first)['status']);
        $this->assertSame(1, $scene['saved']());

        // Pressed again with the picture in hand, it is a new wish. The refused press took none of the two pictures of the day.
        $again = $this->press($scene, $service, $twoADay);
        $this->assertSame("asked\n", fgets($service['pipes'][1]), 'The scene service was not asked again.');
        fwrite($service['pipes'][0], "answer\n");
        $this->assertSame(200, $this->answerOf($again)['status']);
        $third = $this->answerOf($this->press($scene, $service, $twoADay));
        $this->assertSame([429, 'rate_limited'], [$third['status'], $third['body']['error_code'] ?? null]);
    }

    /** The service may have drawn and billed it, so the request ends there and never asks a second time. */
    #[DataProvider('scenes')]
    public function test_a_picture_that_takes_too_long_is_not_asked_for_again(string $who): void
    {
        $scene = $this->sceneOf($who);
        $service = $this->sceneService();

        $answer = $this->answerOf($this->press($scene, $service, ['SCENE_SERVICE_TIMEOUT' => '1']));

        $this->assertSame([503, SceneController::UNAVAILABLE_MESSAGE], [$answer['status'], $answer['body']['message']]);
        $this->assertSame(0, $scene['saved']());
        fwrite($service['pipes'][0], "answer\nanswer\n");
        $this->assertSame("asked\n", fgets($service['pipes'][1]));
        [$said, $none] = [[$service['pipes'][1]], null];
        $this->assertSame(0, stream_select($said, $none, $none, 0, 300_000), 'The scene service was asked again.');
    }

    /** It is paid for: somebody who writes at the moment it comes must not cost the person the picture. */
    #[DataProvider('scenes')]
    public function test_a_picture_that_has_come_waits_for_another_writer(string $who): void
    {
        $scene = $this->sceneOf($who);
        $service = $this->sceneService();
        $picture = $this->press($scene, $service);
        $this->assertSame("asked\n", fgets($service['pipes'][1]), 'The scene service was not asked.');

        $writer = $this->holdWriteLockFor(5 * self::BUSY_TIMEOUT);
        fwrite($service['pipes'][0], "answer\n");

        $answer = $this->answerOf($picture);
        $this->assertSame(200, $answer['status'], json_encode($answer['body']));
        $this->assertSame(1, $scene['saved']());
        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
    }

    /** The list of scenes is only read, but the service is asked for it too, and may take ten seconds. */
    #[DataProvider('scenes')]
    public function test_nobody_waits_while_the_list_of_scenes_comes(string $who): void
    {
        $scene = $this->sceneOf($who);
        $service = $this->sceneService();
        $themes = $this->request('GET', $who === 'customer' ? '/api/customers/scene/themes' : '/api/staff/scene/themes', $scene['session'], $service);
        $this->assertSame("asked\n", fgets($service['pipes'][1]), 'The scene service was not asked.');

        DB::table('users')->where('id', $scene['user']->id)->update(['first_name' => 'Written']);

        fwrite($service['pipes'][0], "answer\n");
        $this->assertSame(200, $this->answerOf($themes)['status']);
    }

    /**
     * Somebody who asks for a picture, and how many are saved for them.
     *
     * @return array{user: User, session: array{array<string, string>, string}, path: string, data: array<string, mixed>, files: array<string, string>, saved: callable(): int}
     */
    private function sceneOf(string $who): array
    {
        $photo = ['image' => $this->folder.'/box.png'];
        if ($who === 'branch') {
            [$user, , $store] = $this->createStoreManagerWithStore('branch@example.com', 'الحميدية');
            copy($this->folder.'/box.png', $this->folder.'/storage/app/public/box.png');
            $request = ProductRequest::query()->create([
                'type' => 'addition', 'requester_id' => $user->id, 'requester_name' => 'Branch Manager', 'store_id' => $store->id, 'status' => 'pending', 'quantity' => 1,
                'proposal' => ['name' => 'مبخرة', 'price' => 120, 'image' => 'box.png'],
            ]);

            return ['user' => $user, 'session' => $this->sessionOf($user), 'path' => "/api/store-manager/product-requests/{$request->id}/scene", 'data' => ['theme_id' => 'old_damascus_wall'], 'files' => [],
                'saved' => fn (): int => isset($request->fresh()->proposal['marketing_scene']) ? 1 : 0];
        }
        $user = $who === 'customer' ? $this->createCustomer()[0] : $this->createAdmin();

        return ['user' => $user, 'session' => $this->sessionOf($user), 'files' => $photo, ...$who === 'customer'
            ? ['path' => '/api/customers/scene/customer-edit', 'data' => ['prompt' => 'In a courtyard', 'source_type' => 'upload'], 'saved' => fn (): int => CustomerSceneEdit::query()->count()]
            : ['path' => '/api/staff/scene/marketing', 'data' => ['theme_id' => 'old_damascus_wall'], 'saved' => fn (): int => MarketingSceneDraft::query()->count()]];
    }

    /** @return array{array<string, string>, string} the cookies and the token of a signed in person */
    private function sessionOf(User $user): array
    {
        $this->signInPortal($user);

        return [$this->unencryptedCookies, $this->defaultHeaders['X-XSRF-TOKEN']];
    }

    /**
     * @param  array{array<string, string>, string}  $session
     * @param  callable(): TestResponse  $request
     */
    private function at(array $session, callable $request, int $status = 200): TestResponse
    {
        [$this->unencryptedCookies, $token] = $session;
        $this->withHeader('X-XSRF-TOKEN', $token);
        auth()->forgetGuards();
        $started = microtime(true);
        $answer = $request()->assertStatus($status);
        $this->assertLessThan(self::AT_ONCE_MS, (microtime(true) - $started) * 1000, 'It had to wait for the picture.');

        return $answer;
    }

    /** @return array{resource, array<int, resource>} */
    private function press(array $scene, array $service, array $env = []): array
    {
        return $this->request('POST', $scene['path'], $scene['session'], $service, $scene['data'], $scene['files'], $env);
    }

    /** Sent from a server process of its own, with the caches of the real server. */
    private function request(string $method, string $path, array $session, array $service, array $data = [], array $files = [], array $env = []): array
    {
        [$process, $pipes] = $this->processes[] = $this->requestFromAnotherProcess($this->folder.'/store.sqlite', $path, $data, $session[0], $session[1], $env + $this->serverEnvironment($service), $files, $method);
        fwrite($pipes[0], "go\n");

        return [$process, $pipes];
    }

    private function serverEnvironment(array $service): array
    {
        return [
            'SCENE_SERVICE_URL' => $service['address'], 'SCENE_SERVICE_API_KEY' => 'test-scene-key', 'SCENE_SERVICE_TIMEOUT' => '30',
            'DB_BUSY_TIMEOUT' => (string) self::BUSY_TIMEOUT, 'CACHE_STORE' => 'database', 'CACHE_FILE_PATH' => $this->folder.'/cache',
            'LARAVEL_STORAGE_PATH' => $this->folder.'/storage', 'BROADCAST_CONNECTION' => 'null', 'APP_KEY' => (string) config('app.key'),
        ];
    }

    /** @return array{status: int, body: array<string, mixed>|null} */
    private function answerOf(array $request): array
    {
        [$process, $pipes] = $request;
        $answer = json_decode((string) fgets($pipes[1]), true) ?? $this->fail('No answer: '.stream_get_contents($pipes[2]));
        // Until its end, because the server still writes after its answer.
        fgets($pipes[1]);
        proc_close($process);

        return $answer;
    }

    /**
     * A stand-in for the scene service: it says `asked` for each picture and answers after a line on its stdin.
     *
     * @return array{address: string, pipes: array<int, resource>}
     */
    private function sceneService(): array
    {
        $script = <<<'PHP'
$server = stream_socket_server('tcp://127.0.0.1:0');
echo 'http://'.stream_socket_get_name($server, false)."\n";
while ($caller = stream_socket_accept($server, 60)) {
    $head = '';
    while (! str_ends_with($head, "\r\n\r\n") && ($line = fgets($caller)) !== false) {
        $head .= $line;
    }
    for ($left = (int) (preg_match('/content-length: (\d+)/i', $head, $length) ? $length[1] : 0); $left > 0; $left -= strlen($part)) {
        $part = fread($caller, $left);
    }
    echo "asked\n";
    fgets(STDIN);
    $body = str_contains(strtok($head, "\n"), '/themes') ? '{"themes":[{"id":"old_damascus_wall","name_en":"Wall","name_ar":"جدار"}]}' : json_encode(['image_base64' => $argv[1], 'model' => 'stand-in']);
    @fwrite($caller, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: ".strlen($body)."\r\n\r\n".$body);
    fclose($caller);
}
PHP;
        $process = proc_open([PHP_BINARY, '-r', $script, self::PNG_BASE64], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => STDERR], $pipes);
        $this->processes[] = [$process, $pipes];

        return ['address' => trim((string) fgets($pipes[1])), 'pipes' => $pipes];
    }

    /** @return list<string> every picture that was drawn and kept */
    private function pictures(): array
    {
        return [...glob($this->folder.'/storage/app/*/scenes/*/*')];
    }
}

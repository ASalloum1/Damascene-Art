<?php

namespace Tests\Feature\Email;

use App\Mail\ReviewReplyMail;
use App\Models\Admin;
use App\Models\Customer;
use App\Models\OneTimeLink;
use App\Models\RateFeedback;
use App\Models\User;
use App\Services\Auth\PasswordResetLink;
use Closure;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Queue\Events\JobQueueing;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\View;
use PDO;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\Concerns\ReadsSentEmails;
use Tests\TestCase;

/**
 * Emails in the database queue of a real SQLite file, where another request can hold the only
 * write lock (#380). The in-memory database of the other tests has no second connection.
 */
class EmailOnSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use ReadsSentEmails;

    private string $folder;

    protected function setUp(): void
    {
        parent::setUp();
        View::addNamespace('email-tests', __DIR__.'/views');
        $this->folder = sys_get_temp_dir().'/damascene-email-sqlite-'.bin2hex(random_bytes(6));
        mkdir($this->folder);
        touch($this->folder.'/store.sqlite');
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.database' => $this->folder.'/store.sqlite',
            // Long enough for a slow machine. SQLite ignores it when it refuses a lock at once.
            'database.connections.sqlite.busy_timeout' => 5000,
            'session.connection' => null,
            'queue.default' => 'database',
            'cache.stores.file' => ['driver' => 'file', 'path' => $this->folder.'/cache'],
        ]);
        DB::purge('sqlite');
        Artisan::call('migrate', ['--force' => true]);
    }

    protected function tearDown(): void
    {
        DB::purge('sqlite');
        exec('rm -rf '.escapeshellarg($this->folder));
        parent::tearDown();
    }

    public function test_when_the_email_cannot_be_stored_the_change_is_not_saved_either(): void
    {
        $this->bootstrapCustomerCsrf();
        DB::statement("CREATE TRIGGER refuse_jobs BEFORE INSERT ON jobs BEGIN SELECT RAISE(ABORT, 'no job today'); END");

        $this->register()->assertStatus(500);
        $this->assertDatabaseCount('users', 0);

        // So the person can simply try again.
        DB::statement('DROP TRIGGER refuse_jobs');
        $this->register()->assertStatus(202);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('jobs', 1);
    }

    public function test_an_email_is_rolled_back_with_the_change_it_belongs_to(): void
    {
        DB::beginTransaction();
        User::factory()->create();
        Mail::to('customer@example.com')->send(new SampleMail);
        $this->assertDatabaseCount('jobs', 1);
        DB::rollBack();

        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('jobs', 0);
    }

    public function test_a_staff_reply_waits_out_another_request_that_is_writing(): void
    {
        $admin = User::factory()->create(['type' => 'admin', 'password' => Hash::make('password123')]);
        Admin::query()->create(['user_id' => $admin->id]);
        $review = RateFeedback::query()->create([
            'customer_id' => Customer::query()->create(['user_id' => User::factory()->create(['type' => 'customers'])->id])->id,
            'feedback' => 'Helpful team.', 'rate' => 5, 'status' => 'pending',
        ]);
        $this->signInPortal($admin);
        $writer = null;
        Event::listen(function (JobQueueing $event) use (&$writer): void {
            $this->assertSame(ReviewReplyMail::class, $event->job->displayName());
            $writer = $this->holdWriteLockFor(100);
        });

        $this->postJson('/api/admin/reviews/customer/'.$review->id.'/reply', [
            'subject' => 'شكراً لملاحظتك',
            'message' => 'نقدّر مشاركتك ونعمل على تحسين تجربتك.',
        ])->assertOk();

        $this->assertDatabaseCount('jobs', 1);
        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
    }

    public function test_an_invoice_asked_for_again_is_queued_after_the_request_has_committed(): void
    {
        $order = $this->placeOrder();
        DB::table('jobs')->delete();
        $openTransactions = null;
        Event::listen(function (JobQueueing $event) use (&$openTransactions): void {
            $openTransactions = DB::transactionLevel();
        });

        $this->postJson("/api/customers/orders/{$order->id}/invoice")->assertStatus(202);

        $this->assertSame(0, $openTransactions);
        $this->assertDatabaseCount('jobs', 1);
        Artisan::call('queue:work', ['--once' => true, '--sleep' => 0]);
        $this->assertDatabaseCount('jobs', 0);
        $this->assertStringContainsString($order->order_number, $this->sentEmails()->sole()->getSubject());
    }

    public function test_an_email_is_not_sent_again_when_its_finished_job_could_not_be_deleted(): void
    {
        // Two emails with the same content are still two emails.
        Mail::to('customer@example.com')->send(new SampleMail);
        Mail::to('customer@example.com')->send(new SampleMail);
        $writer = new PDO('sqlite:'.$this->folder.'/store.sqlite');
        $sent = 0;
        Event::listen(function (MessageSent $event) use ($writer, &$sent): void {
            if (++$sent === 1) {
                $writer->exec('BEGIN IMMEDIATE');
            }
        });

        $this->runWorker();
        $writer->exec('ROLLBACK');
        $this->assertCount(1, $this->sentEmails());
        $this->assertDatabaseCount('jobs', 2);

        $this->travel(2)->minutes();
        $this->runWorker();
        $this->runWorker();
        $this->assertCount(2, $this->sentEmails());
        $this->assertDatabaseCount('jobs', 0);
    }

    public function test_an_email_that_left_counts_as_sent_even_when_that_cannot_be_noted(): void
    {
        Exceptions::fake();
        config(['cache.stores.file.path' => $this->folder.'/store.sqlite/not-a-folder']);
        Mail::to('customer@example.com')->send(new SampleMail);

        $this->runWorker();

        $this->assertCount(1, $this->sentEmails());
        $this->assertDatabaseCount('jobs', 0);
        Exceptions::assertReportedCount(1);
    }

    public function test_the_worker_waits_for_requests_that_are_writing_so_every_email_leaves_once(): void
    {
        $customers = array_map(fn (int $number): string => "customer{$number}@example.com", range(1, 10));
        foreach ($customers as $customer) {
            Mail::to($customer)->send(new ReviewReplyMail('store', 1, 'شكراً لملاحظتك', 'نقدّر مشاركتك.', 'رنا'));
        }
        $requests = $this->keepWriting();
        $worker = $this->startDevWorker();

        for ($waited = 0; DB::table('jobs')->exists() && $waited < 60; $waited += 0.1) {
            usleep(100_000);
        }
        $this->assertTrue($requests->isRunning(), $requests->getErrorOutput());
        $worker->stop();
        $requests->stop();
        $log = $worker->getOutput().$worker->getErrorOutput();

        $this->assertSame([], DB::table('failed_jobs')->pluck('exception')->map(fn (string $exception): string => strtok($exception, "\n"))->all());
        $sentTo = array_map(fn (string $file): string => json_decode(file_get_contents($file), true)['to'][0], glob($this->folder.'/mail/*.json'));
        $this->assertEqualsCanonicalizing($customers, $sentTo, $log);
        $this->assertDatabaseCount('jobs', 0);
        $this->assertStringNotContainsString('database is locked', $log);
    }

    /** It asks every few seconds, day and night, and would each time refuse the request that is about to write. */
    public function test_a_worker_without_a_job_never_asks_for_the_write_lock(): void
    {
        $writer = new PDO('sqlite:'.$this->folder.'/store.sqlite');
        $writer->exec('BEGIN IMMEDIATE');

        $worker = $this->startDevWorker('queue:work', '--once', '--sleep=0');

        // Asking for it would end after 5 seconds with "database is locked".
        $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
        $this->assertSame('', $worker->getErrorOutput());
    }

    /**
     * On 2026-12-23 a customer's new password was refused because the queue worker was writing. A
     * portal request reads its session first, and SQLite refuses the first write after a read at once.
     *
     * @param  Closure(self): array<string, mixed>  $prepare  what the request sends
     */
    #[DataProvider('customerActions')]
    public function test_a_customers_action_waits_out_another_request_that_is_writing(string $path, int $status, Closure $prepare): void
    {
        $body = $prepare($this);
        $writer = $this->holdWriteLockFor(100);

        $this->postJson("/api/customers/{$path}", $body)->assertStatus($status);

        $this->assertSame(0, $writer->wait(), $writer->getErrorOutput());
    }

    /** @return array<string, array{string, int, Closure(self): array<string, mixed>}> */
    public static function customerActions(): array
    {
        $password = ['password' => 'new-password', 'password_confirmation' => 'new-password'];
        $visitor = fn (Closure $body): Closure => function (self $test) use ($body): array {
            $test->bootstrapCustomerCsrf();

            return $body($test->createCustomer()[0]);
        };

        return [
            'sign-up' => ['register', 202, $visitor(fn (): array => ['first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555', 'email' => 'rama@example.com', 'address' => 'Bab Touma', ...$password])],
            'activation link' => ['activation-link', 202, $visitor(fn (User $user): array => ['email' => $user->email])],
            'activation' => ['activation', 200, $visitor(function (User $user): array {
                $user->forceFill(['activated_at' => null])->save();

                return ['token' => OneTimeLink::issue($user, OneTimeLink::ACTIVATION, $user->email)];
            })],
            'password link' => ['password-reset-link', 202, $visitor(fn (User $user): array => ['email' => $user->email])],
            'first password link' => ['profile/password-link', 202, function (self $test): array {
                $test->signInPortal($test->createCustomer()[0]);

                return [];
            }],
            'new password' => ['password-reset', 200, $visitor(fn (User $user): array => ['token' => (new PasswordResetLink($user->id, Password::createToken($user)))->sealed(), ...$password])],
            'email confirmation' => ['email-confirmation', 200, $visitor(fn (User $user): array => ['token' => OneTimeLink::issue($user, OneTimeLink::EMAIL_CHANGE, 'other@example.com')])],
            'add to cart' => ['product-carts', 201, function (self $test): array {
                [$user, $cart] = $test->fillCart();
                $test->signInPortal($user);

                return ['product_id' => $cart->productCarts->first()->product_id, 'count' => 1];
            }],
            'order' => ['checkout', 201, function (self $test): array {
                [$user, $cart] = $test->fillCart();
                $test->signInPortal($user);

                return $test->checkoutDetails($cart);
            }],
        ];
    }

    /**
     * The worker of `npm run dev` (tools/dev/parts.mjs) with the database settings of .env.example.
     * `timeout` gives it a process group of its own, so stop() also ends the child it started.
     */
    private function startDevWorker(string ...$command): Process
    {
        mkdir($this->folder.'/storage/framework/views', recursive: true);
        $worker = new Process(['timeout', '90', PHP_BINARY, 'artisan', ...($command ?: ['queue:listen', '--tries=1', '--timeout=0'])], base_path(), [
            'APP_KEY' => config('app.key'),
            'DB_DATABASE' => $this->folder.'/store.sqlite',
            'DB_BUSY_TIMEOUT' => '250',
            'QUEUE_CONNECTION' => 'database',
            'CACHE_STORE' => 'database',
            'MAIL_MAILER' => 'capture',
            'MAIL_CAPTURE_PATH' => $this->folder.'/mail',
            'LARAVEL_STORAGE_PATH' => $this->folder.'/storage',
            'LOG_CHANNEL' => 'stderr',
        ]);
        $worker->start();

        return $worker;
    }

    /**
     * Other requests: one holds the write lock for a second, the next ones for a moment. The durations are
     * random: with a regular rhythm the worker once met the lock at every try until its 5 seconds were over.
     */
    private function keepWriting(): Process
    {
        $requests = new Process([PHP_BINARY, '-r', <<<'PHP'
            $database = new PDO('sqlite:'.$argv[1]);
            for ($milliseconds = 1000; ; $milliseconds = random_int(10, 50)) {
                $database->exec('BEGIN IMMEDIATE');
                echo 'locked';
                usleep($milliseconds * 1000);
                $database->exec('ROLLBACK');
                usleep(random_int(10_000, 30_000));
            }
            PHP, $this->folder.'/store.sqlite']);
        $requests->start();
        $requests->waitUntil(fn (string $type, string $output): bool => str_contains($output, 'locked'));

        return $requests;
    }

    /** Another process takes the write lock before this returns, and gives it back by itself. */
    private function holdWriteLockFor(int $milliseconds): Process
    {
        $writer = new Process([PHP_BINARY, '-r', <<<'PHP'
            $database = new PDO('sqlite:'.$argv[1]);
            $database->exec('BEGIN IMMEDIATE');
            echo 'locked';
            usleep($argv[2] * 1000);
            $database->exec('ROLLBACK');
            PHP, $this->folder.'/store.sqlite', (string) $milliseconds]);
        $writer->start();
        $writer->waitUntil(fn (string $type, string $output): bool => $output === 'locked');

        return $writer;
    }

    private function register()
    {
        return $this->postJson('/api/customers/register', [
            'first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555', 'email' => 'rama@example.com',
            'password' => 'password123', 'password_confirmation' => 'password123', 'address' => 'Bab Touma, Damascus',
        ]);
    }
}

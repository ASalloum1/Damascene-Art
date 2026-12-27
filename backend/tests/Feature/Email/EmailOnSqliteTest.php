<?php

namespace Tests\Feature\Email;

use App\Mail\ReviewReplyMail;
use App\Models\Admin;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\User;
use App\Queue\PoliteSqliteConnection;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Queue\Events\JobQueueing;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\View;
use PDO;
use PDOException;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\Concerns\ReadsSentEmails;
use Tests\Concerns\UsesSqliteFile;
use Tests\TestCase;

/**
 * Emails in the database queue of a real SQLite file, where another request can hold the only
 * write lock (#380). CustomerWritesOnSqliteTest covers the customer's own actions there.
 */
class EmailOnSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use ReadsSentEmails;
    use UsesSqliteFile {
        setUp as private setUpSqliteFile;
    }

    protected function setUp(): void
    {
        $this->setUpSqliteFile();
        View::addNamespace('email-tests', __DIR__.'/views');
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

        $worker = $this->startDevWorker(['queue:work', '--once', '--sleep=0']);

        // Asking for it would end after 5 seconds with "database is locked".
        $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
        $this->assertSame('', $worker->getErrorOutput());
    }

    /**
     * Every staff request reads first and writes last, and SQLite refuses that write while the worker has a lock.
     * Each of the worker's tries has one for some microseconds: measured, 1 write in 2,300 still meets it. A
     * worker that waits with the lock refuses about every third.
     */
    public function test_the_worker_leaves_requests_alone_that_have_read_and_write_a_moment_later(): void
    {
        foreach (range(1, 20) as $number) {
            Mail::to("customer{$number}@example.com")->send(new ReviewReplyMail('store', 1, 'شكراً لملاحظتك', 'نقدّر مشاركتك.', 'رنا'));
        }
        $request = new PDO('sqlite:'.$this->folder.'/store.sqlite');
        // Only the read waits this long, when a busy disk makes the worker's commit slow. A write after a read never waits.
        $request->exec('PRAGMA busy_timeout = 5000');
        $worker = $this->startDevWorker(['queue:work', '--stop-when-empty', '--sleep=0']);

        $answers = ['saved' => 0, 'refused' => 0];
        while ($worker->isRunning()) {
            $request->exec('BEGIN');
            $request->query('SELECT count(*) FROM users')->fetchAll();
            usleep(20_000);
            try {
                $request->exec("INSERT INTO cache (key, value, expiration) VALUES ('request-{$answers['saved']}', '1', 1)");
                $request->exec('COMMIT');
                $answers['saved']++;
            } catch (PDOException) {
                $request->exec('ROLLBACK');
                $answers['refused']++;
            }
            usleep(5_000);
        }

        $this->assertLessThanOrEqual(1, $answers['refused'], json_encode($answers));
        // Enough of them met the worker: on a busy disk each read waits longer, and fewer fit beside it.
        $this->assertGreaterThanOrEqual(5, $answers['saved']);
        $this->assertSame([0, 20], [DB::table('jobs')->count(), count(glob($this->folder.'/mail/*.json'))], $worker->getErrorOutput());
    }

    /**
     * A customer's scene reads first, waits for its service and then saves what was paid for (ADR 0054, "Not
     * covered"). Nobody else can commit meanwhile, so a worker that insists gains nothing and costs the scene.
     */
    public function test_the_worker_lets_a_scene_save_its_picture_and_sends_the_email_afterwards(): void
    {
        Mail::to('customer@example.com')->send(new ReviewReplyMail('store', 1, 'شكراً لملاحظتك', 'نقدّر مشاركتك.', 'رنا'));
        $scene = $this->startReading();
        $worker = $this->startDevWorker(['queue:work', '--once', '--sleep=0']);

        usleep(8_000_000);
        $this->assertTrue($worker->isRunning(), $worker->getErrorOutput());
        $this->saveAndCommit($scene);

        $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
        $this->assertSame([0, 0, 1], [DB::table('jobs')->count(), DB::table('failed_jobs')->count(), count(glob($this->folder.'/mail/*.json'))]);
    }

    /** A `queue:work` that goes on after a refused COMMIT would keep the store locked until it is restarted. */
    public function test_a_worker_whose_patience_ends_in_a_refusal_leaves_no_lock_behind(): void
    {
        Mail::to('customer@example.com')->send(new ReviewReplyMail('store', 1, 'شكراً لملاحظتك', 'نقدّر مشاركتك.', 'رنا'));
        $reader = $this->startReading();
        $worker = $this->startDevWorker(['queue:work', '--max-jobs=1', '--sleep=0'], ['DB_QUEUE_PATIENCE' => '0']);

        $worker->waitUntil(fn (string $type, string $output): bool => str_contains($output, 'database is locked'));
        $this->saveAndCommit($reader);

        $this->assertSame(0, $worker->wait(), $worker->getErrorOutput());
        $this->assertSame([0, 0, 1], [DB::table('jobs')->count(), DB::table('failed_jobs')->count(), count(glob($this->folder.'/mail/*.json'))]);
    }

    #[TestWith([180])]
    #[TestWith([600])]
    public function test_the_workers_patience_outlasts_the_longest_scene(int $timeout): void
    {
        config(['services.scene.timeout' => $timeout]);

        $this->assertGreaterThanOrEqual($timeout + 10, PoliteSqliteConnection::patience());
    }

    /** A request that has read and has not written yet, with the database settings of .env.example. */
    private function startReading(): PDO
    {
        $request = new PDO('sqlite:'.$this->folder.'/store.sqlite');
        $request->exec('PRAGMA busy_timeout = 250');
        $request->exec('BEGIN');
        $request->query('SELECT count(*) FROM users')->fetchAll();

        return $request;
    }

    /** SQLite throws here when anybody else holds or waits for the write lock. */
    private function saveAndCommit(PDO $request): void
    {
        $request->exec("INSERT INTO cache (key, value, expiration) VALUES ('request', '1', 1)");
        $request->exec('COMMIT');
    }

    /**
     * The worker of `npm run dev` (tools/dev/parts.mjs) with the database settings of .env.example.
     * `timeout` gives it a process group of its own, so stop() also ends the child it started.
     *
     * @param  list<string>  $command
     * @param  array<string, string>  $settings
     */
    private function startDevWorker(array $command = ['queue:listen', '--tries=1', '--timeout=0'], array $settings = []): Process
    {
        mkdir($this->folder.'/storage/framework/views', recursive: true);
        $worker = new Process(['timeout', '90', PHP_BINARY, 'artisan', ...$command], base_path(), [
            ...$settings,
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

    private function register()
    {
        return $this->postJson('/api/customers/register', [
            'first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555', 'email' => 'rama@example.com',
            'password' => 'password123', 'password_confirmation' => 'password123',
        ]);
    }
}

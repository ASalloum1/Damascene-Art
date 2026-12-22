<?php

namespace Tests\Feature\Email;

use App\Mail\ReviewReplyMail;
use App\Models\Admin;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\User;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Queue\Events\JobQueueing;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\View;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\TestCase;

/**
 * Emails in the database queue of a real SQLite file, where another request can hold the only
 * write lock (#380). The in-memory database of the other tests has no second connection.
 */
class EmailOnSqliteTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;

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
        Storage::fake('public');
        Storage::fake('local');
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
        $this->assertStringContainsString($order->order_number, Mail::mailer()->getSymfonyTransport()->messages()->sole()->getOriginalMessage()->getSubject());
    }

    public function test_an_email_is_not_sent_again_when_its_finished_job_could_not_be_deleted(): void
    {
        // Two emails with the same content are still two emails.
        Mail::to('customer@example.com')->send(new SampleMail);
        Mail::to('customer@example.com')->send(new SampleMail);
        $writer = new \PDO('sqlite:'.$this->folder.'/store.sqlite');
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

    private function runWorker(): void
    {
        $this->app->make(Kernel::class)->call('queue:work', ['--once' => true, '--sleep' => 0]);
    }

    private function sentEmails(): Collection
    {
        return Mail::mailer()->getSymfonyTransport()->messages();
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

<?php

namespace Tests\Feature\Email;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\User;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\TestCase;

/**
 * A staff reply to a review (#380) and an order's emails (#381, #382), from the API to an SMTP server,
 * through the database queue and Laravel's real worker. The other backend tests run the queue
 * inside the request.
 */
class EmailDeliveryTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use PlacesOnlineOrders;
    use RefreshDatabase;

    // `.internal` never resolves on the internet, and unlike the RFC 2606 names it is not skipped.
    private const RECIPIENT = 'buyer.sentinel@shop.internal';

    private const REPLY = 'نقدّر مشاركتك ونعمل على تحسين تجربتك.';

    private string $folder;

    private string $logFile;

    private Process $smtp;

    protected function setUp(): void
    {
        parent::setUp();
        $this->folder = sys_get_temp_dir().'/damascene-email-'.bin2hex(random_bytes(6));
        mkdir($this->folder);
        $this->logFile = $this->folder.'/laravel.log';
        $this->smtp = new Process([PHP_BINARY, __DIR__.'/smtp-server.php', $this->folder]);
        $this->smtp->setTimeout(null);
        $this->smtp->start();
        $this->smtp->waitUntil(fn (string $type, string $output): bool => str_contains($output, "\n"));

        config([
            'queue.default' => 'database',
            'mail.default' => 'gmail',
            'mail.mailers.gmail.scheme' => 'smtp',
            'mail.mailers.gmail.host' => '127.0.0.1',
            'mail.mailers.gmail.port' => (int) $this->smtp->getOutput(),
            'mail.mailers.gmail.username' => 'store.sentinel@shop.internal',
            'mail.mailers.gmail.from.address' => 'store.sentinel@shop.internal',
            'logging.default' => 'single',
            'logging.channels.single.path' => $this->logFile,
        ]);
        Log::forgetChannel('single');
    }

    protected function tearDown(): void
    {
        $this->smtp->stop(0);
        array_map('unlink', glob($this->folder.'/*'));
        rmdir($this->folder);
        parent::tearDown();
    }

    public function test_a_reply_waits_out_a_sending_outage_and_then_arrives_once(): void
    {
        touch($this->folder.'/reject');

        $this->replyToReview()->assertOk()->assertJsonPath('data.sent', true);

        $this->assertSame(1, DB::table('jobs')->count(), 'the email waits in the queue');
        $this->assertNothingReadable(DB::table('jobs')->value('payload'));

        $this->runWorker();
        $this->assertSame([], $this->receivedEmails());
        $this->assertSame(1, DB::table('jobs')->count(), 'the refused email stays queued for another attempt');
        $this->assertSame(0, DB::table('failed_jobs')->count());

        unlink($this->folder.'/reject');
        $this->runWorker();
        $this->assertSame([], $this->receivedEmails(), 'the next attempt waits its turn');

        $this->travel(2)->minutes();
        $this->runWorker();
        $this->runWorker();
        $this->assertSame(0, DB::table('jobs')->count());
        [$email] = $this->receivedEmails();
        $this->assertCount(1, $this->receivedEmails());
        $this->assertStringContainsString('To: '.self::RECIPIENT, $email);
        $this->assertStringContainsString('From: Damascene Art <', $email);
        $this->assertStringContainsString(self::REPLY, quoted_printable_decode($email));
        $this->assertNothingReadable(file_get_contents($this->logFile));
    }

    public function test_after_a_day_of_refusals_the_email_is_kept_as_a_failed_job_without_personal_data(): void
    {
        touch($this->folder.'/reject');
        $review = $this->review();
        $this->replyToReview($review)->assertOk();
        $start = now();

        $lastAttempt = null;
        for ($attempts = 0; DB::table('jobs')->exists() && $attempts < 50; $attempts++) {
            $this->travelTo(now()->max(Date::createFromTimestamp((int) DB::table('jobs')->value('available_at'))));
            $lastAttempt = now();
            $this->runWorker();
        }

        $this->assertEqualsWithDelta(24, $start->diffInHours($lastAttempt), 0.1, 'the attempts cover a day');
        $this->assertGreaterThan(5, $attempts);

        $failed = DB::table('failed_jobs')->sole();
        $this->assertNothingReadable($failed->payload);
        $this->assertNothingReadable($failed->exception);

        $log = file_get_contents($this->logFile);
        $this->assertNothingReadable($log);
        $this->assertMatchesRegularExpression('/testing\.ERROR: .*given up.*"ReviewReplyMail".*"store review '.$review->id.'"/', $log);

        // `php artisan queue:retry all` sends it once the service is back.
        unlink($this->folder.'/reject');
        $this->artisan('queue:retry', ['id' => ['all']])->assertSuccessful();
        $this->runWorker();
        $this->assertCount(1, $this->receivedEmails());
    }

    public function test_an_order_is_confirmed_while_sending_is_down_and_its_invoice_arrives_once_later(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        touch($this->folder.'/reject');

        $order = $this->placeOrder(email: self::RECIPIENT);

        $this->assertSame('new', $order->status);
        $this->assertNotNull($order->order_number);
        $this->assertSame(1, DB::table('jobs')->count(), 'the invoice waits in the queue');
        $this->assertNothingReadable(DB::table('jobs')->value('payload'));
        $this->assertSame([], Storage::disk('local')->allFiles(), 'the pictures are not made in the customer\'s request');

        $this->runWorker();
        $this->assertSame([], $this->receivedEmails());

        unlink($this->folder.'/reject');
        $this->travel(2)->minutes();
        $this->runWorker();
        $this->runWorker();

        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertCount(1, $this->receivedEmails());
        $this->assertStringContainsString('To: '.self::RECIPIENT, $this->receivedEmails()[0]);
        $this->assertStringContainsString($order->order_number, quoted_printable_decode($this->receivedEmails()[0]));
        $this->assertStringContainsString('Content-Type: image/jpeg', $this->receivedEmails()[0]);
    }

    public function test_an_order_cancelled_before_its_invoice_left_gets_only_the_cancellation_email(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        touch($this->folder.'/reject');
        $order = $this->placeOrder(email: self::RECIPIENT);
        $this->runWorker();
        $this->assertSame(1, DB::table('jobs')->count(), 'the refused invoice waits for another attempt');

        $this->signInPortal($this->createRefusingOnlineManager())
            ->postJson('/api/online-manager/orders/'.$order->id.'/cancel')->assertOk();
        $this->assertSame(2, DB::table('jobs')->count(), 'the cancellation waits beside it');
        unlink($this->folder.'/reject');
        $this->travel(2)->minutes();
        $this->runWorker();
        $this->runWorker();

        $this->assertCount(1, $this->receivedEmails());
        $this->assertStringContainsString('لا يلزمك دفع أي مبلغ', quoted_printable_decode($this->receivedEmails()[0]));
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    private function runWorker(): void
    {
        // The dev worker's own options (tools/dev/parts.mjs): the email's attempts must win over --tries=1.
        $this->app->make(Kernel::class)->call('queue:work', ['--once' => true, '--tries' => 1, '--timeout' => 0, '--sleep' => 0]);
    }

    /** @return list<string> */
    private function receivedEmails(): array
    {
        return array_map(file_get_contents(...), glob($this->folder.'/*.eml'));
    }

    private function assertNothingReadable(string $text): void
    {
        foreach (['sentinel', 'https://mail.test', self::REPLY, trim(json_encode(self::REPLY), '"')] as $private) {
            $this->assertStringNotContainsString($private, $text);
        }
    }

    private function replyToReview(?RateFeedback $review = null)
    {
        $review ??= $this->review();
        $admin = User::query()->create([
            'first_name' => 'Store', 'last_name' => 'Admin', 'email' => 'admin@example.com',
            'password' => Hash::make('password123'), 'type' => 'admin', 'status' => 'active',
        ]);
        Admin::query()->create(['user_id' => $admin->id]);

        return $this->signInPortal($admin)->postJson('/api/admin/reviews/customer/'.$review->id.'/reply', [
            'subject' => 'شكراً لملاحظتك',
            'message' => self::REPLY,
        ]);
    }

    private function review(): RateFeedback
    {
        $buyer = User::query()->create([
            'first_name' => 'Buyer', 'last_name' => 'One', 'email' => self::RECIPIENT,
            'password' => Hash::make('password123'), 'type' => 'customers', 'status' => 'active',
        ]);
        $customer = Customer::query()->create(['user_id' => $buyer->id]);

        return RateFeedback::query()->create([
            'customer_id' => $customer->id, 'feedback' => 'Helpful team.', 'rate' => 5, 'status' => 'pending',
        ]);
    }
}

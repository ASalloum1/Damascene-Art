<?php

namespace Tests\Feature\Email;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\View;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mime\Email;
use Tests\Concerns\ReadsSentEmails;
use Tests\TestCase;

/** What every store email shares (#380): when it leaves, its language, its layout and its links. */
class StoreMailTest extends TestCase
{
    use ReadsSentEmails;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        View::addNamespace('email-tests', __DIR__.'/views');
        config(['app.storefront_url' => 'https://shop.test/']);
    }

    /** @return array<string, array{?string, string, string, string}> given, language, direction, subject */
    public static function languages(): array
    {
        return [
            'Arabic' => ['ar', 'ar', 'rtl', 'طلبك'],
            'English' => ['en', 'en', 'ltr', 'Your order'],
            'none given' => [null, 'ar', 'rtl', 'طلبك'],
        ];
    }

    #[DataProvider('languages')]
    public function test_the_layout_follows_the_language_the_caller_sets(?string $given, string $lang, string $direction, string $subject): void
    {
        Mail::to('customer@example.com')->locale($given)->send(new SampleMail);

        $email = $this->sentEmail();
        $this->assertSame($subject, $email->getSubject());
        $html = $email->getHtmlBody();
        $this->assertStringContainsString("<html lang=\"{$lang}\" dir=\"{$direction}\">", $html);
        $this->assertStringContainsString('sample content', $html);
        $this->assertSame(['https://shop.test', 'https://shop.test/orders/12?from=email', 'https://shop.test/contact'], $this->links($html));
        // "Damascene Art" alone under the logo, in both languages (ADR 0054). As text, so the store is
        // named with pictures off too.
        $this->assertMatchesRegularExpression('~<a href="https://shop.test"[^>]*>\s*<img src="cid:[^"]*" alt="" width="84"[^>]*>\s*<span dir="ltr" lang="en" [^>]*>Damascene Art</span>\s*</a>~', $html);
        $this->assertStringNotContainsString('الفن الدمشقي', $html);
        $this->assertMatchesRegularExpression('~<h1 [^>]*><span dir="ltr">Sample title</span></h1>~', $html);
        $this->assertStringContainsString('content="light only"', $html);
        $this->assertSame('Damascene Art', $email->getFrom()[0]->getName());
    }

    public function test_the_logo_is_the_one_of_the_site(): void
    {
        $this->assertFileEquals(base_path('../frontend/customer-guest/public/logo/plain-64@3x.png'), resource_path('email/logo.png'));
    }

    /** Gmail removes <bdi>, and nothing says that it keeps dir="auto": EmailText writes the direction out. */
    public function test_no_email_view_relies_on_what_gmail_drops_or_writes_a_colour_of_its_own(): void
    {
        $views = [...glob(resource_path('views/emails/*.blade.php')), ...glob(resource_path('views/components/email/*.blade.php'))];
        $this->assertGreaterThan(8, count($views));

        foreach ($views as $view) {
            $this->assertDoesNotMatchRegularExpression('/<bdi|dir="auto"|[:"]\s*#[0-9a-f]{3,8}\b/i', file_get_contents($view), basename($view));
        }
    }

    public function test_a_review_reply_uses_the_layout_and_links_to_the_configured_storefront(): void
    {
        $admin = User::query()->create([
            'first_name' => 'Store', 'last_name' => 'Admin', 'email' => 'admin@example.com',
            'password' => Hash::make('password123'), 'type' => 'admin', 'status' => 'active',
        ]);
        Admin::query()->create(['user_id' => $admin->id]);
        $buyer = User::query()->create([
            'first_name' => 'Rana <b>', 'last_name' => 'One', 'email' => 'buyer@example.com',
            'password' => Hash::make('password123'), 'type' => 'customers', 'status' => 'active',
        ]);
        $review = RateFeedback::query()->create([
            'customer_id' => Customer::query()->create(['user_id' => $buyer->id])->id,
            'feedback' => 'Helpful team.', 'rate' => 5, 'status' => 'pending',
        ]);
        $this->signInPortal($admin);

        // A link built from the request would lead to the host the request names.
        $this->withHeader('X-Forwarded-Host', 'attacker.test')
            ->postJson('http://attacker.test/api/admin/reviews/customer/'.$review->id.'/reply', [
                'subject' => 'شكراً لملاحظتك',
                'message' => "السطر الأول.\nالسطر الثاني <script>.",
            ])->assertOk();

        $email = $this->sentEmail();
        $this->assertSame('buyer@example.com', $email->getTo()[0]->getAddress());
        $this->assertSame('شكراً لملاحظتك', $email->getSubject());
        $html = $email->getHtmlBody();
        $this->assertStringContainsString('<html lang="ar" dir="rtl">', $html);
        $this->assertMatchesRegularExpression('~<h1 [^>]*><span dir="rtl">شكراً لملاحظتك</span></h1>~u', $html);
        $this->assertStringContainsString('مرحباً <span dir="ltr">Rana &lt;b&gt; One</span>،', $html);
        $this->assertStringContainsString("السطر الأول.<br />\nالسطر الثاني &lt;script&gt;.", $html);
        $this->assertSame(['https://shop.test', 'https://shop.test/contact'], $this->links($html));
        $this->assertStringNotContainsString('attacker.test', $email->toString());
    }

    public function test_an_email_leaves_only_after_its_transaction_commits(): void
    {
        DB::transaction(function (): void {
            Mail::to('customer@example.com')->send(new SampleMail);
            $this->assertCount(0, $this->sentEmails());
        });
        $this->assertCount(1, $this->sentEmails());

        try {
            DB::transaction(function (): void {
                Mail::to('customer@example.com')->send(new SampleMail);
                throw new \RuntimeException('the order was not saved');
            });
        } catch (\RuntimeException) {
            // Rolled back on purpose.
        }
        $this->assertCount(1, $this->sentEmails());
    }

    public function test_an_email_that_no_longer_applies_when_its_turn_comes_is_dropped(): void
    {
        config(['queue.default' => 'database']);
        Mail::to('customer@example.com')->send(new SampleMail);
        Mail::to('customer@example.com')->send(new SampleMail);

        $this->artisan('queue:work', ['--once' => true]);
        $this->assertCount(1, $this->sentEmails());

        Cache::put('order 12 cancelled', true);
        $this->artisan('queue:work', ['--once' => true]);

        $this->assertCount(1, $this->sentEmails());
        $this->assertSame(0, DB::table('jobs')->count() + DB::table('failed_jobs')->count());
    }

    public function test_turning_gmail_off_also_stops_the_emails_already_waiting(): void
    {
        config([
            'queue.default' => 'database',
            'mail.default' => 'gmail',
            'mail.mailers.gmail.transport' => 'array',
            'mail.mailers.gmail.from.address' => 'store@shop.internal',
        ]);
        Mail::to('buyer@shop.internal')->send(new SampleMail);
        $this->assertSame(1, DB::table('jobs')->count());

        config(['mail.default' => 'array']);
        $this->artisan('queue:work', ['--once' => true]);

        $this->assertCount(0, Mail::mailer('gmail')->getSymfonyTransport()->messages());
        $this->assertCount(1, $this->sentEmails());
    }

    private function sentEmail(): Email
    {
        return $this->sentEmails()->sole();
    }

    /** @return list<string> */
    private function links(string $html): array
    {
        preg_match_all('/href="([^"]*)"/', $html, $matches);

        return $matches[1];
    }
}

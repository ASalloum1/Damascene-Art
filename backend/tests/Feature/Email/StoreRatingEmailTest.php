<?php

namespace Tests\Feature\Email;

use App\Models\Cart;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mime\Email;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\TestCase;

/** The one email that asks a customer to rate the store after a delivery (#382). */
class StoreRatingEmailTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use PlacesOnlineOrders;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        config(['app.storefront_url' => 'https://shop.test']);
    }

    public function test_a_delivery_the_online_manager_records_asks_for_one_rating_in_arabic(): void
    {
        $order = $this->shippedOrder();

        $this->postJson("/api/online-manager/orders/{$order->id}/deliver")->assertOk();
        $this->postJson("/api/online-manager/orders/{$order->id}/deliver")->assertConflict();

        $email = $this->ratingRequests()->sole();
        $this->assertSame('customer@example.com', $email->getTo()[0]->getAddress());
        $this->assertSame("كيف كان تعاملك معنا في طلبك رقم \u{2066}{$order->order_number}\u{2069}؟", $email->getSubject());
        foreach (['dir="rtl"', 'تقييم المتجر</span></h1>', "سُلِّم طلبك رقم \u{2066}{$order->order_number}\u{2069}.", 'التواصل والتغليف والتوصيل', 'href="https://shop.test/orders/'.$order->id.'?rate=store"', 'قيّم تعاملك مع المتجر'] as $fact) {
            $this->assertStringContainsString($fact, $email->getHtmlBody());
        }
    }

    public function test_a_delivery_the_admin_records_asks_in_the_language_of_the_order(): void
    {
        $order = $this->shippedOrder(['language' => 'en']);
        $this->signInPortal($this->createAdmin());

        $this->postJson("/api/admin/orders/{$order->id}/status", ['status' => 'completed'])->assertOk();
        $this->postJson("/api/admin/orders/{$order->id}/status", ['status' => 'completed'])->assertConflict();

        $email = $this->ratingRequests()->sole();
        $this->assertSame("How was our service on order \u{2066}{$order->order_number}\u{2069}?", $email->getSubject());
        $this->assertStringContainsString('Rate the store', $email->getHtmlBody());
    }

    /** @return array<string, array{string}> */
    public static function staffOfTheOlderRoute(): array
    {
        return ['the Admin' => ['admin'], 'the branch manager' => ['store-manager']];
    }

    #[DataProvider('staffOfTheOlderRoute')]
    public function test_a_delivery_of_an_order_without_allocations_asks_once(string $portal): void
    {
        $order = $this->placeOlderOrder();
        $order->update(['status' => 'shipped']);
        $this->signInPortal($portal === 'admin' ? $this->createAdmin() : User::query()->where('email', 'manager@example.com')->sole());

        $this->postJson("/api/{$portal}/orders/{$order->id}/status", ['status' => 'completed'])->assertOk();
        $this->postJson("/api/{$portal}/orders/{$order->id}/status", ['status' => 'completed'])->assertOk();

        $this->assertCount(1, $this->ratingRequests());
    }

    /** @return array<string, array{bool}> */
    public static function ordersWithAndWithoutAllocations(): array
    {
        return ['with allocations' => [true], 'without allocations' => [false]];
    }

    #[DataProvider('ordersWithAndWithoutAllocations')]
    public function test_an_order_delivered_again_after_a_correction_is_asked_about_once(bool $allocated): void
    {
        $order = $allocated ? $this->shippedOrder() : $this->placeOlderOrder();
        $order->update(['status' => 'shipped']);
        $this->signInPortal($this->createAdmin());

        $this->postJson("/api/admin/orders/{$order->id}/status", ['status' => 'completed'])->assertOk();
        $order->refresh()->update(['status' => 'shipped']);
        $this->postJson("/api/admin/orders/{$order->id}/status", ['status' => 'completed'])->assertOk();

        $this->assertCount(1, $this->ratingRequests());
    }

    public function test_two_clicks_at_once_ask_once(): void
    {
        $order = $this->placeOlderOrder();
        $order->update(['status' => 'shipped']);
        $this->signInPortal($this->createAdmin());
        // The other click finishes just after this one has read the order.
        $clicked = false;
        Event::listen('eloquent.retrieved: '.Cart::class, function () use ($order, &$clicked): void {
            if (! $clicked) {
                $clicked = true;
                app(BackofficeService::class)->updateOrderStatus($order->id, 'completed');
            }
        });

        $this->postJson("/api/admin/orders/{$order->id}/status", ['status' => 'completed'])->assertOk();

        $this->assertTrue($clicked);
        $this->assertCount(1, $this->ratingRequests());
    }

    public function test_an_order_rated_while_the_email_waited_is_not_asked_about(): void
    {
        config(['queue.default' => 'database']);
        $order = $this->shippedOrder();
        $this->postJson("/api/online-manager/orders/{$order->id}/deliver")->assertOk();
        $this->signInPortal($order->customer->user)
            ->postJson('/api/customers/store-feedback', ['order_id' => $order->id, 'rating' => 5])->assertCreated();

        $this->runWorker();

        $this->assertCount(0, $this->ratingRequests());
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    /** @return array<string, array{string, bool}> */
    public static function laterStatuses(): array
    {
        return [
            'still delivered' => ['completed', true],
            // A returned order was delivered first, and the store can be rated for it (ADR 0031).
            'returned' => ['returned', true],
            'corrected to cancelled' => ['cancelled', false],
            'corrected to preparing' => ['processing', false],
        ];
    }

    #[DataProvider('laterStatuses')]
    public function test_the_email_leaves_only_for_an_order_the_customer_can_rate(string $status, bool $sent): void
    {
        config(['queue.default' => 'database']);
        $order = $this->shippedOrder();
        $this->postJson("/api/online-manager/orders/{$order->id}/deliver")->assertOk();
        Cart::query()->whereKey($order->id)->update(['status' => $status]);

        $this->runWorker();

        $this->assertCount($sent ? 1 : 0, $this->ratingRequests());
        $this->assertSame(0, DB::table('jobs')->count());
    }

    /** Shipped by the online manager, who stays signed in. */
    private function shippedOrder(array $fields = []): Cart
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $order = $this->shippedOnlineOrder($this->createRefusingOnlineManager(), $this->onlineStockProduct($store, 'Rated box'), 'customer@example.com');
        $order->update($fields);

        return $order;
    }

    private function runWorker(): void
    {
        $this->app->make(Kernel::class)->call('queue:work', ['--once' => true, '--sleep' => 0]);
    }

    /** @return Collection<int, Email> every sent email but the invoice of the order itself */
    private function ratingRequests(): Collection
    {
        return Mail::mailer()->getSymfonyTransport()->messages()
            ->map(fn ($message) => $message->getOriginalMessage())
            ->reject(fn (Email $email): bool => str_contains($email->getSubject(), 'فاتورة'))
            ->values();
    }
}

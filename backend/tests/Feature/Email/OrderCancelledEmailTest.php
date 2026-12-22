<?php

namespace Tests\Feature\Email;

use App\Mail\OrderCancelledMail;
use App\Mail\StoreRatingMail;
use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mime\Email;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\Concerns\ReadsSentEmails;
use Tests\TestCase;

/** The email an online order's customer gets when the store cancels it (#382). */
class OrderCancelledEmailTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use PlacesOnlineOrders;
    use ReadsSentEmails;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        config(['app.storefront_url' => 'https://shop.test']);
    }

    public function test_an_order_the_online_manager_cancels_sends_one_short_arabic_email(): void
    {
        $order = $this->placeOrder();
        $this->signInPortal($this->createRefusingOnlineManager());

        $this->postJson("/api/online-manager/orders/{$order->id}/cancel")->assertOk();
        $this->postJson("/api/online-manager/orders/{$order->id}/cancel")->assertOk();

        $email = $this->cancellationEmails()->sole();
        $this->assertSame('customer@example.com', $email->getTo()[0]->getAddress());
        $this->assertSame("إلغاء طلبك رقم \u{2066}{$order->order_number}\u{2069}", $email->getSubject());
        $html = $email->getHtmlBody();
        foreach (['dir="rtl"', 'إلغاء الطلب</span></h1>', "أُلغي طلبك رقم \u{2066}{$order->order_number}\u{2069}.", 'ليس عليك دفع أي مبلغ', 'href="https://shop.test/orders/'.$order->id.'"', 'عرض الطلب'] as $fact) {
            $this->assertStringContainsString($fact, $html);
        }
        $this->assertStringNotContainsString('Online Manager', $html, 'the email names nobody from the store');
    }

    /** @return array<string, array{string}> */
    public static function staffOfTheOlderRoute(): array
    {
        return ['the Admin' => ['admin'], 'the branch manager' => ['store-manager']];
    }

    #[DataProvider('staffOfTheOlderRoute')]
    public function test_an_order_without_allocations_sends_one_email_in_its_own_language(string $portal): void
    {
        $order = $this->placeOlderOrder('en');
        $this->signInPortal($portal === 'admin' ? $this->createAdmin() : User::query()->where('email', 'manager@example.com')->sole());

        $this->postJson("/api/{$portal}/orders/{$order->id}/status", ['status' => 'cancelled'])->assertOk();
        $this->postJson("/api/{$portal}/orders/{$order->id}/status", ['status' => 'cancelled'])->assertOk();

        $email = $this->cancellationEmails()->sole();
        $this->assertSame("Your order \u{2066}{$order->order_number}\u{2069} was cancelled", $email->getSubject());
        foreach (['dir="ltr"', 'Order cancelled</span></h1>', 'There is nothing to pay for this order.', 'View order'] as $fact) {
            $this->assertStringContainsString($fact, $email->getHtmlBody());
        }
    }

    public function test_two_clicks_at_once_send_one_email_and_return_the_stock_once(): void
    {
        $order = $this->placeOlderOrder();
        $box = Product::query()->where('name', 'صندوق صدف')->sole();
        $this->signInPortal($this->createAdmin());
        // The other click finishes just after this one has read the order.
        $clicked = false;
        Event::listen('eloquent.retrieved: '.Cart::class, function () use ($order, &$clicked): void {
            if (! $clicked) {
                $clicked = true;
                app(BackofficeService::class)->updateOrderStatus($order->id, 'cancelled');
            }
        });

        $this->postJson("/api/admin/orders/{$order->id}/status", ['status' => 'cancelled'])->assertOk();

        $this->assertTrue($clicked);
        $this->assertCount(1, $this->cancellationEmails());
        $this->assertSame((int) $box->amount + 2, (int) $box->fresh()->amount);
    }

    public function test_a_refused_delivery_and_a_returned_order_send_nothing(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createRefusingOnlineManager();
        Mail::fake();
        $this->refusedOnlineOrder($onlineManager, $this->onlineStockProduct($store, 'Refused box'));

        $returned = $this->shippedOnlineOrder($onlineManager, $this->onlineStockProduct($store, 'Returned box'));
        OrderItemAllocation::query()->whereHas('productCart', fn ($line) => $line->where('cart_id', $returned->id))->delete();
        $this->signInPortal($this->createAdmin());
        $this->postJson("/api/admin/orders/{$returned->id}/status", ['status' => 'returned'])->assertOk();
        // An Admin who then corrects the closed order's status cancels nothing.
        $this->postJson("/api/admin/orders/{$returned->id}/status", ['status' => 'cancelled'])->assertOk();

        Mail::assertNothingOutgoing();
    }

    /** The customer has the products and paid for them, so the email's "nothing to pay" would be wrong. */
    public function test_an_order_already_delivered_sends_nothing_when_staff_cancel_it(): void
    {
        $order = $this->placeOlderOrder();
        $order->forceFill(['status' => 'shipped'])->save();
        $this->signInPortal($this->createAdmin());
        Mail::fake();

        foreach (['completed', 'cancelled'] as $status) {
            $this->postJson("/api/admin/orders/{$order->id}/status", ['status' => $status])->assertOk();
        }

        $this->assertSame('cancelled', $order->fresh()->status);
        Mail::assertQueued(StoreRatingMail::class);
        Mail::assertNotQueued(OrderCancelledMail::class);
    }

    public function test_the_email_is_dropped_when_the_order_is_no_longer_cancelled(): void
    {
        $order = $this->placeOrder();

        Mail::send(new OrderCancelledMail($order));

        $this->assertCount(0, $this->cancellationEmails());
    }

    /** @return Collection<int, Email> every sent email but the invoice of the order itself */
    private function cancellationEmails(): Collection
    {
        return $this->sentEmails()
            ->reject(fn (Email $email): bool => str_contains($email->getSubject(), 'فاتورة') || str_contains($email->getSubject(), 'Invoice'))
            ->values();
    }
}

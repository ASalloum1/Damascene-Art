<?php

namespace Tests\Feature\Email;

use App\Mail\OrderInvoiceMail;
use App\Models\Cart;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\TestCase;

/** Which sales get an invoice, how many, and in which language (#381). EmailDeliveryTest has the outages. */
class OrderInvoiceSendingTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
    }

    public function test_confirming_an_order_sends_one_invoice_and_confirming_again_sends_none(): void
    {
        Mail::fake();
        [$user, $cart] = $this->fillCart();

        $this->confirmOrder($user, $cart)->assertCreated();
        $this->confirmOrder($user, $cart)->assertNotFound();

        Mail::assertOutgoingCount(1);
        Mail::assertQueued(OrderInvoiceMail::class, fn (OrderInvoiceMail $mail): bool => $mail->hasTo('customer@example.com') && $mail->record() === "order {$cart->id}");
    }

    public function test_an_order_that_could_not_be_confirmed_sends_nothing(): void
    {
        Mail::fake();
        [$user, $cart] = $this->fillCart();
        StoreStockBalance::query()->update(['quantity' => 0]);

        $this->confirmOrder($user, $cart)->assertConflict();

        Mail::assertNothingOutgoing();
    }

    public function test_special_wholesale_and_branch_sales_send_nothing(): void
    {
        Mail::fake();
        [$customer] = $this->createCustomer();
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);

        $this->signInPortal($customer);
        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom', 'budget' => 320, 'lines' => [['product_id' => $product->id, 'quantity' => 1, 'description' => 'Engrave a name']],
        ])->assertCreated();
        $this->postJson('/api/customers/special-orders', [
            'type' => 'wholesale', 'organization' => ['name' => 'Jasmine', 'type' => 'hotel'],
            'contact' => ['phone' => '+963 944 123 456'], 'delivery' => ['city' => 'Damascus'],
            'lines' => [['product_id' => $product->id, 'quantity' => 40]],
        ])->assertCreated();

        $tab = (string) Str::uuid();
        $this->signInPortal($manager);
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => $tab])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', ['tab_id' => $tab, 'revision' => 0, 'product_id' => $product->id, 'quantity' => 1])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => $tab, 'revision' => 1])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/sale', [
            'tab_id' => $tab, 'revision' => 1, 'confirmation_key' => (string) Str::uuid(), 'prices' => [],
        ])->assertCreated();

        Mail::assertNothingOutgoing();
    }

    /** @return array<string, array{?string, string, string}> */
    public static function languages(): array
    {
        return [
            'Arabic' => ['ar', 'ar', 'فاتورة طلبك'],
            'English' => ['en', 'en', 'Invoice for your order'],
            'a browser set to English' => ['en-GB,en;q=0.9,fr;q=0.8', 'en', 'Invoice for your order'],
            'a language the site does not have' => ['fr', 'ar', 'فاتورة طلبك'],
        ];
    }

    #[DataProvider('languages')]
    public function test_the_order_keeps_the_site_language_and_its_invoice_uses_it(string $requested, string $saved, string $subject): void
    {
        $order = $this->placeOrder(language: $requested);

        $this->assertSame($saved, $order->language);
        $this->assertStringStartsWith($subject, $this->lastSubject());
    }

    public function test_an_order_from_before_languages_were_saved_gets_an_arabic_invoice(): void
    {
        $order = $this->placeOrder(language: 'en');
        $order->update(['language' => null]);

        Mail::send(new OrderInvoiceMail($order->fresh()));

        $this->assertStringStartsWith('فاتورة طلبك', $this->lastSubject());
    }

    /** @return array<string, array{string, bool}> */
    public static function statuses(): array
    {
        return [
            'a cart' => ['in-progres', false],
            'cancelled' => ['cancelled', false],
            'cancelled, in an older spelling' => ['canceled', false],
            'cancelled, in older Arabic' => ['ملغي', false],
            'new' => ['new', true],
            'shipped' => ['shipped', true],
            'delivered' => ['completed', true],
            'returned' => ['returned', true],
        ];
    }

    #[DataProvider('statuses')]
    public function test_only_a_placed_order_that_was_not_cancelled_gets_an_invoice(string $status, bool $sent): void
    {
        $order = $this->placeOrder();
        Cart::query()->whereKey($order->id)->update(['status' => $status]);

        Mail::send(new OrderInvoiceMail($order->fresh()));

        $this->assertCount($sent ? 2 : 1, Mail::mailer()->getSymfonyTransport()->messages());
    }

    private function lastSubject(): string
    {
        return Mail::mailer()->getSymfonyTransport()->messages()->last()->getOriginalMessage()->getSubject();
    }
}

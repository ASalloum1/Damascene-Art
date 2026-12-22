<?php

namespace Tests\Feature\Email;

use App\Mail\OrderInvoiceMail;
use App\Models\Address;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Product;
use App\Models\ProductCart;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\View;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mailer\SentMessage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The order invoice (#381). Until the owner chooses, every fact is checked in all three designs. */
class OrderInvoiceTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['app.storefront_url' => 'https://shop.test']);
        // 22:30 UTC is already the next day in Damascus.
        Carbon::setTestNow('2026-12-22 22:30:00');
    }

    /** @return array<string, array{string}> */
    public static function designs(): array
    {
        return ['design A' => ['A'], 'design B' => ['B'], 'design C' => ['C']];
    }

    #[DataProvider('designs')]
    public function test_an_order_inside_syria_with_a_coupon_in_arabic(string $design): void
    {
        $order = $this->placeOrder('SY', coupon: true);

        [$message, $text] = $this->send($design, $order, 'ar');

        $this->assertSame('customer@example.com', $message->getOriginalMessage()->getTo()[0]->getAddress());
        $this->assertSame("فاتورة طلبك {$order->order_number}", $message->getOriginalMessage()->getSubject());
        foreach ([
            $order->order_number, '23 ديسمبر 2026',
            'Rana Khatib', '0999000111', 'Bab Touma Street', 'Damascus', 'سوريا',
            'صندوق صدف', '2', '$92.75', '$185.50', 'مرآة', '$1,000.00',
            '$1,185.50', 'WELCOME10', '−$118.55', '$1,066.95',
            'الدفع عند الاستلام', 'عرض الطلب',
        ] as $fact) {
            $this->assertStringContainsString($fact, $text);
        }
        $this->assertStringNotContainsString('Pearl box', $text);
        $this->assertStringContainsString('href="https://shop.test/orders/'.$order->id.'"', $message->getOriginalMessage()->getHtmlBody());
    }

    #[DataProvider('designs')]
    public function test_an_order_abroad_without_a_coupon_in_english(string $design): void
    {
        [$message, $text] = $this->send($design, $order = $this->placeOrder('DE'), 'en');

        $this->assertSame("Invoice for your order {$order->order_number}", $message->getOriginalMessage()->getSubject());
        // The mirror has no English name, so its Arabic one stands.
        foreach (['23 December 2026', 'Germany', 'Pearl box', 'مرآة', 'Order total', '$1,185.50', 'Our team will contact you', 'View order'] as $fact) {
            $this->assertStringContainsString($fact, $text);
        }
        foreach (['صندوق صدف', 'Discount', 'Cash on delivery', '−$'] as $absent) {
            $this->assertStringNotContainsString($absent, $text);
        }
    }

    #[DataProvider('designs')]
    public function test_the_invoice_keeps_what_the_customer_bought(string $design): void
    {
        $order = $this->placeOrder('SY');
        Product::query()->where('name', 'صندوق صدف')->firstOrFail()
            ->forceFill(['name' => 'اسم جديد', 'name_en' => 'Renamed', 'new_price' => 5, 'old_price' => 5])->save();

        [, $english] = $this->send($design, $order->fresh(), 'en');
        [, $arabic] = $this->send($design, $order->fresh(), 'ar');

        $this->assertStringContainsString('Pearl box', $english);
        $this->assertStringContainsString('صندوق صدف', $arabic);
        $this->assertStringContainsString('$92.75', $english);
        $this->assertStringNotContainsString('Renamed', $english);
    }

    #[DataProvider('designs')]
    public function test_a_picture_is_a_small_jpeg_inside_the_email_and_a_missing_one_leaves_its_line(string $design): void
    {
        $order = $this->placeOrder('SY');
        [$message, $text] = $this->send($design, $order, 'ar');

        $pictures = $message->getOriginalMessage()->getAttachments();
        $this->assertCount(1, $pictures);
        $this->assertSame('image/jpeg', $pictures[0]->getContentType());
        $picture = getimagesizefromstring($pictures[0]->getBody());
        $this->assertSame([480, 480, 'image/jpeg'], [$picture[0], $picture[1], $picture['mime']]);
        $this->assertStringContainsString('src="cid:', $message->getOriginalMessage()->getHtmlBody());
        $this->assertStringContainsString('Content-ID', $message->toString());
        $this->assertStringContainsString('مرآة', $text);

        // The photo is deleted, or cannot be read, after the order.
        foreach (['delete', 'spoil'] as $harm) {
            foreach (Storage::disk('public')->allFiles() as $file) {
                $harm === 'delete' ? Storage::disk('public')->delete($file) : Storage::disk('public')->put($file, 'not a picture');
            }
            [$message, $text] = $this->send($design, $order, 'ar');
            $this->assertSame([], $message->getOriginalMessage()->getAttachments());
            $this->assertStringContainsString('صندوق صدف', $text);
            $this->assertNotSame('', $message->toString());
            Storage::disk('public')->put('products/box.webp', 'not a picture');
        }
    }

    private function placeOrder(string $country, bool $coupon = false): Cart
    {
        [$user, $customer] = $this->createCustomer();
        [, , $store] = $this->createStoreManagerWithStore();
        $box = $this->createProduct($store, 'صندوق صدف', oldPrice: 92.75, newPrice: 92.75);
        $mirror = $this->createProduct($store, 'مرآة', oldPrice: 1000, newPrice: 1000);
        ob_start();
        imagewebp(imagecreatetruecolor(1600, 900));
        Storage::disk('public')->put('products/box.webp', ob_get_clean());
        $box->forceFill(['name_en' => 'Pearl box', 'image' => Storage::disk('public')->url('products/box.webp')])->save();
        $mirror->forceFill(['image' => null])->save();
        if ($coupon) {
            Coupon::query()->create(['name' => 'Welcome', 'code' => 'WELCOME10', 'type' => 'percentage', 'value' => 10, 'is_active' => true]);
        }
        $cart = Cart::query()->create([
            'customer_id' => $customer->id, 'status' => 'in-progres', 'coupon_name' => $coupon ? 'WELCOME10' : null,
            'total_price_before_coupon' => 1185.50, 'total_price_after_coupon' => 1185.50,
        ]);
        ProductCart::query()->create(['cart_id' => $cart->id, 'product_id' => $box->id, 'count' => 2, 'sum_price' => 185.50]);
        ProductCart::query()->create(['cart_id' => $cart->id, 'product_id' => $mirror->id, 'count' => 1, 'sum_price' => 1000]);
        $address = Address::query()->create([
            'customer_id' => $customer->id, 'country' => $country, 'city' => 'Damascus', 'street' => 'Bab Touma Street',
        ]);

        $this->signInPortal($user)->postJson('/api/customers/checkout', [
            'first_name' => 'Rana', 'last_name' => 'Khatib', 'phone' => '0999000111',
            'address_id' => $address->id, 'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
        ])->assertCreated();

        return $cart->fresh();
    }

    /** @return array{SentMessage, string} the sent email and what a reader sees of it */
    private function send(string $design, Cart $order, string $language): array
    {
        View::getFinder()->flush();
        View::getFinder()->setPaths([base_path("prototype/invoice-email/designs/{$design}"), resource_path('views')]);
        Mail::send((new OrderInvoiceMail($order))->locale($language));
        $message = Mail::mailer()->getSymfonyTransport()->messages()->last();
        // Without the hidden line that only the inbox shows.
        $html = preg_replace('#<div style="display:none.*?</div>#s', '', $message->getOriginalMessage()->getHtmlBody(), 1, $hidden);
        $this->assertSame(1, $hidden);

        return [$message, html_entity_decode(strip_tags($html))];
    }
}

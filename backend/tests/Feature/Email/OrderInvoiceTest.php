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
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mime\Part\DataPart;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\TestCase;

/**
 * What the order invoice says (#381). Until the owner chooses, every fact is checked in every
 * design. When it is sent is in OrderInvoiceSendingTest.
 */
class OrderInvoiceTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        config(['app.storefront_url' => 'https://shop.test']);
        // 22:30 UTC is already the next day in Damascus.
        Carbon::setTestNow('2026-12-22 22:30:00');
    }

    /** @return array<string, array{string}> */
    public static function designs(): array
    {
        return ['design A' => ['a'], 'design B' => ['b'], 'design C' => ['c'], ...self::storeDesigns()];
    }

    /** The second round: the site's own look, with the texts the owner asked to cut. */
    public static function storeDesigns(): array
    {
        return ['design D' => ['d'], 'design E' => ['e'], 'design F' => ['f']];
    }

    #[DataProvider('designs')]
    public function test_an_order_inside_syria_with_a_coupon_in_arabic(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        $order = $this->placeOrder('SY', 'ar', coupon: true);

        [$message, $text] = $this->lastInvoice();

        $this->assertSame('customer@example.com', $message->getOriginalMessage()->getTo()[0]->getAddress());
        $this->assertSame("فاتورة طلبك {$order->order_number}", $message->getOriginalMessage()->getSubject());
        foreach ([
            $order->order_number, '23 ديسمبر 2026',
            'Rana Khatib', '0999000111', 'Bab Touma Street', 'Damascus', 'سوريا',
            'صندوق صدف', '2', '$92.75', '$185.50', 'مرآة', '$1,000.00',
            '$1,185.50', 'WELCOME10', '−$118.55', '$1,066.95', 'لا يشمل تكلفة الشحن',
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
        config(['mail.invoice_design' => $design]);
        $order = $this->placeOrder('DE', 'en');

        [$message, $text] = $this->lastInvoice();

        $this->assertSame("Invoice for your order {$order->order_number}", $message->getOriginalMessage()->getSubject());
        // The mirror has no English name, so its Arabic one stands.
        foreach (['23 December 2026', 'Germany', 'Pearl box', 'مرآة', 'Order total', '$1,185.50', 'contact you', 'View order'] as $fact) {
            $this->assertStringContainsString($fact, $text);
        }
        foreach (['صندوق صدف', 'Products subtotal', 'Discount', 'Cash on delivery', '−$'] as $absent) {
            $this->assertStringNotContainsString($absent, $text);
        }
    }

    /** @return array<string, array{string, string}> */
    public static function designsAndLanguages(): array
    {
        $cases = [];
        foreach (self::designs() as $name => [$design]) {
            $cases["{$name}, Arabic"] = [$design, 'ar'];
            $cases["{$name}, English"] = [$design, 'en'];
        }

        return $cases;
    }

    /** A second invoice (#382) is the first one again, whatever changed in the store and the account since. */
    #[DataProvider('designsAndLanguages')]
    public function test_the_invoice_keeps_what_the_customer_bought(string $design, string $language): void
    {
        config(['mail.invoice_design' => $design]);
        $order = $this->placeOrder('SY', $language, coupon: true);
        [$first] = $this->lastInvoice();

        Product::query()->update(['name' => 'اسم جديد', 'name_en' => 'Renamed', 'new_price' => 5, 'old_price' => 5]);
        Coupon::query()->delete();
        Address::query()->update(['street' => 'Another street', 'city' => 'Homs']);
        $order->customer->user->update(['first_name' => 'Changed', 'phone' => '0999999999']);
        Carbon::setTestNow(now()->addMonth());

        [$second, $text] = $this->resend($order);
        $this->assertStringContainsString($language === 'ar' ? 'صندوق صدف' : 'Pearl box', $text);
        $this->assertSame($this->withoutPictureIds($first), $this->withoutPictureIds($second));
    }

    #[DataProvider('designs')]
    public function test_a_picture_is_a_small_jpeg_inside_the_email_and_a_missing_one_leaves_its_line(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        $this->placeOrder();
        [$message, $text] = $this->lastInvoice();

        $pictures = $this->photos($message);
        $this->assertCount(1, $pictures);
        $picture = getimagesizefromstring($pictures[0]->getBody());
        $this->assertSame([480, 480, 'image/jpeg'], [$picture[0], $picture[1], $picture['mime']]);
        $this->assertStringContainsString('src="cid:', $message->getOriginalMessage()->getHtmlBody());
        $this->assertStringContainsString('Content-ID', $message->toString());
        $this->assertStringContainsString('مرآة', $text);
    }

    #[DataProvider('designs')]
    public function test_a_photo_that_cannot_be_read_leaves_its_line_without_a_picture(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        [$user, $cart] = $this->fillCart();
        Storage::disk('public')->put('products/box.webp', 'not a picture');
        $this->confirmOrder($user, $cart)->assertCreated();

        [$message, $text] = $this->lastInvoice();

        $this->assertSame([], $this->photos($message));
        $this->assertStringContainsString('صندوق صدف', $text);
        $this->assertNotSame('', $message->toString());
    }

    #[DataProvider('storeDesigns')]
    public function test_a_store_design_says_how_to_pay_in_syria_in_three_words(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        $this->placeOrder('SY', 'ar');

        [, $text] = $this->lastInvoice();

        $this->assertStringContainsString('الدفع عند الاستلام', $text);
        $this->assertSame(1, substr_count($text, 'الدفع'));
        // Between the total and the button (the owner, 2026-12-23).
        $this->assertMatchesRegularExpression('/إجمالي الطلب.*لا يشمل تكلفة الشحن.*الدفع عند الاستلام\s*عرض الطلب/su', $text);
    }

    /** The owner's layout of 2026-12-23: name and phone in one row, the whole address in the next. */
    public function test_the_delivery_stands_in_labelled_fields(): void
    {
        config(['mail.invoice_design' => 'd']);
        $this->placeOrder('SY', 'ar');

        [$message, $text] = $this->lastInvoice();

        $this->assertMatchesRegularExpression('/اسم العميل\s+\S[^\n]*\s+رقم الهاتف\s+0999000111\s+العنوان\s+Bab Touma Street، Damascus، سوريا/u', $text);
        $this->assertStringNotContainsString('التوصيل إلى', $text);
        $this->assertSame(1, substr_count($text, __('emails.invoice.check_address', locale: 'ar')));
        $this->assertMatchesRegularExpression('/white-space:nowrap;[^>]*>\s*<span dir="ltr">0999000111/', $message->getOriginalMessage()->getHtmlBody(), 'a phone number never breaks');
    }

    #[DataProvider('languages')]
    public function test_the_store_is_named_damascene_art_with_its_arabic_name_under_it(string $language, string $start): void
    {
        config(['mail.invoice_design' => 'd']);
        $this->placeOrder('SY', $language);

        [$message, $text] = $this->lastInvoice();

        $this->assertMatchesRegularExpression('/Damascene Art\s+الفن الدمشقي/u', $text);
        $this->assertMatchesRegularExpression('/<a [^>]*text-align:'.$start.';[^>]*>\s*<span lang="en"/', $message->getOriginalMessage()->getHtmlBody());
    }

    /** @return array<string, array{string, string}> */
    public static function languages(): array
    {
        return ['Arabic' => ['ar', 'right'], 'English' => ['en', 'left']];
    }

    public function test_design_d_keeps_the_parts_of_design_a(): void
    {
        config(['mail.invoice_design' => 'd']);
        $this->placeOrder('SY', 'ar');

        [, $text] = $this->lastInvoice();

        foreach (['رقم الطلب', 'تاريخ الطلب', 'المنتج', 'الكمية', 'المجموع'] as $label) {
            $this->assertStringContainsString($label, $text);
        }
    }

    #[DataProvider('storeDesigns')]
    public function test_a_store_design_promises_contact_abroad_in_one_line(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        $this->placeOrder('DE', 'en');

        [, $text] = $this->lastInvoice();

        $this->assertStringContainsString('We will contact you about shipping and payment.', $text);
        $this->assertSame(1, substr_count($text, 'payment'));
    }

    /** With pictures off the store's name still stands, and nothing in the email is left as a file to download. */
    #[DataProvider('storeDesigns')]
    public function test_a_store_design_names_the_store_in_text_and_shows_every_picture_it_carries(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        $this->placeOrder();
        [$message, $text] = $this->lastInvoice();
        $html = $message->getOriginalMessage()->getHtmlBody();

        $this->assertStringContainsString('الفن الدمشقي', $text);
        $this->assertStringContainsString('Damascene Art', $text);
        $this->assertStringContainsString('content="light only"', $html);
        $source = $message->toString();
        $this->assertStringContainsString('multipart/related', $source);
        $this->assertStringNotContainsString('Content-Disposition: attachment', $source);
        foreach ($message->getOriginalMessage()->getAttachments() as $picture) {
            $this->assertStringContainsString('src="cid:'.$picture->getContentId().'"', $html);
        }
    }

    /** Gmail removes <bdi>, and a phone or a discount without its own direction is then read from the wrong end. */
    #[DataProvider('storeDesigns')]
    public function test_a_store_design_gives_every_value_a_direction_that_gmail_keeps(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        $order = $this->placeOrder(coupon: true);
        $html = $this->lastInvoice()[0]->getOriginalMessage()->getHtmlBody();

        $this->assertStringNotContainsString('<bdi', $html);
        $this->assertStringNotContainsString('dir="auto"', $html);
        foreach ([$order->order_number, '0999000111', 'Rana Khatib', 'Bab Touma Street', 'WELCOME10', '−$118.55', '$1,066.95'] as $value) {
            $this->assertStringContainsString("<span dir=\"ltr\">{$value}</span>", $html);
        }
        foreach (['صندوق صدف', 'سوريا', '23 ديسمبر 2026'] as $value) {
            $this->assertStringContainsString("<span dir=\"rtl\">{$value}</span>", $html);
        }
        // The inbox shows this line as plain text.
        $this->assertStringContainsString("إجمالي الطلب \u{2066}\$1,066.95\u{2069}. إليك تفاصيل المنتجات", $html);
    }

    /** The store can replace or delete a photo; the customer's next invoice (#382) still shows what they bought. */
    public function test_an_invoice_sent_again_keeps_the_picture_of_a_photo_that_is_gone(): void
    {
        $order = $this->placeOrder();
        [$first] = $this->lastInvoice();
        Storage::disk('public')->delete('products/box.webp');

        [$second] = $this->resend($order);

        $this->assertCount(1, $second->getOriginalMessage()->getAttachments());
        $this->assertSame(
            $first->getOriginalMessage()->getAttachments()[0]->getBody(),
            $second->getOriginalMessage()->getAttachments()[0]->getBody(),
        );
        // One small file for the photo, however many orders and invoices show it, and none of it public.
        $this->assertCount(1, Storage::disk('local')->allFiles());
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_an_invoice_is_sent_with_its_picture_when_the_copy_cannot_be_kept(): void
    {
        Storage::disk('local')->put('email-pictures', 'a file where the folder should be');

        $this->placeOrder();

        $this->assertCount(1, $this->lastInvoice()[0]->getOriginalMessage()->getAttachments());
    }

    /** @return array<string, array{?string, bool}> */
    public static function countries(): array
    {
        return [
            'the code' => ['SY', true],
            'typed in Arabic' => ['سوريا', true],
            'typed in English' => ['Syria', true],
            'the full name' => ['الجمهورية العربية السورية', true],
            'never saved' => [null, true],
            'another code' => ['LB', false],
            'another country typed in Arabic' => ['ألمانيا', false],
            'another country typed in English' => ['Germany', false],
        ];
    }

    #[DataProvider('countries')]
    public function test_the_payment_sentence_follows_the_country_the_order_goes_to(?string $country, bool $insideSyria): void
    {
        $order = $this->placeOrder();
        $order->shipping->update(['country' => $country]);

        [, $text] = $this->resend($order);

        foreach (['تدفع إجمالي الطلب للمندوب عند الاستلام، وتدفع له تكلفة الشحن منفصلة.', 'الدفع عند الاستلام'] as $inside) {
            $this->assertSame($insideSyria, str_contains($text, $inside));
        }
        $this->assertSame(! $insideSyria, str_contains($text, 'يتواصل معك الفريق لتوضيح طريقة الشحن وتكلفتها ووسيلة الدفع، ولا نشحن طلبك إلا بعد موافقتك.'));
    }

    /** Only a customer who asks for it again (#382) gets the invoice of an order from before these were saved. */
    #[DataProvider('designs')]
    public function test_an_order_from_before_the_shipping_policy_lists_its_fees_and_names_its_products(string $design): void
    {
        config(['mail.invoice_design' => $design]);
        $order = $this->placeOrder(language: 'en');
        $order->update(['language' => null, 'order_number' => null, 'placed_at' => null, 'payment_method' => 'bank_transfer']);
        $order->shipping->update(['recipient_name' => null, 'recipient_phone' => null, 'shipping_fee' => 35, 'wrapping_type' => 'gift']);
        ProductCart::query()->update(['product_snapshot' => null]);
        Product::query()->where('name', 'مرآة')->firstOrFail()->delete();

        [, $text] = $this->resend($order);

        foreach ([
            "ORD-20261223-000{$order->id}", '23 ديسمبر 2026', 'Rana Khatib', '0999000111',
            'صندوق صدف', '$92.75', 'منتج لم يعد في المتجر', '$1,000.00',
            'مجموع المنتجات', '$1,185.50', 'تكلفة الشحن', '$35.00', 'التغليف', '$30.00', '$1,250.50',
            'تحويل بنكي', 'إجمالي الطلب يشمل تكلفة الشحن.',
        ] as $fact) {
            $this->assertStringContainsString($fact, $text);
        }
        foreach (['لا يشمل تكلفة الشحن', 'منفصلة', 'الخصم', '#'] as $absent) {
            $this->assertStringNotContainsString($absent, $text);
        }
    }

    /** @return array{SentMessage, string} */
    private function resend(Cart $order): array
    {
        Mail::send(new OrderInvoiceMail($order->fresh()));

        return $this->lastInvoice();
    }

    /** @return list<DataPart> the product photos, without the pattern some designs carry */
    private function photos(SentMessage $message): array
    {
        return array_values(array_filter(
            $message->getOriginalMessage()->getAttachments(),
            fn (DataPart $part): bool => $part->getContentType() === 'image/jpeg',
        ));
    }

    /** @return array{SentMessage, string} the sent email and what a reader sees of it */
    private function lastInvoice(): array
    {
        $message = Mail::mailer()->getSymfonyTransport()->messages()->last();
        // Without the hidden line that only the inbox shows.
        $html = preg_replace('#<div style="display:none.*?</div>#s', '', $message->getOriginalMessage()->getHtmlBody(), 1, $hidden);
        $this->assertSame(1, $hidden);

        return [$message, html_entity_decode(strip_tags($html))];
    }

    private function withoutPictureIds(SentMessage $message): string
    {
        return preg_replace('/cid:[^"]+/', 'cid:', $message->getOriginalMessage()->getHtmlBody());
    }
}

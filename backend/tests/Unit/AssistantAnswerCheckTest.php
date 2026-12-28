<?php

namespace Tests\Unit;

use App\Services\assistant\AnswerCheck;
use App\Services\assistant\FoundProduct;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** No amount reaches a customer that neither the shop nor the customer named (#199). */
class AssistantAnswerCheckTest extends TestCase
{
    /** @return array<string, array{string}> */
    public static function honestProductSentences(): array
    {
        return self::table([
            'هاتان هديتان تناسبان أمك.',
            'أرخصهما بسعر $95.',
            'سعره $95.00 فقط.',
            'سعره ٩٥ دولاراً.',
            'سعره خمسة وتسعون دولاراً.',
            'It costs ninety-five dollars.',
            'It costs 95 USD.',
            'الأول 95$ والثاني 1,200$.',
            'الثاني بألف ومئتي دولار، أي $1200.',
            // The customer wrote «بحدود الخمسين دولار» and "100".
            'كلاهما فوق ميزانيتك ($50).',
            'Both are above your $100 budget.',
            // In the product's own text.
            'قطرها 40 سم.',
            // How many are shown.
            'هذه 2 من صوانينا.',
            'واحدة من أجمل القطع عندنا، وهي أول ما أقترحه.',
            'One of the two is lighter.',
            'لست الكل، قطعة هادئة.',
        ]);
    }

    /** @return array<string, array{string}> */
    public static function inventedProductSentences(): array
    {
        return self::table([
            'سعرها $85.',
            'سعرها 85 فقط.',
            'سعرها ٨٥ دولاراً.',
            'سعرها خمسة وثمانون دولاراً.',
            'بخمسة وثمانين دولار بس.',
            'ثمنها مية وعشرين دولار.',
            'ثمنها خمسطعش دولار.',
            'It costs eighty-five dollars.',
            'It costs a hundred and ten dollars.',
            'بين $80 و$95.',
            'بين $95-110.',
            'بسعر 95 ريال.',
            'بسعر 95 ر.س',
            'بسعر 95 ألف ليرة.',
            'Only €95.',
            'Only 95 pounds.',
            'السعر $1,150.',
            'السعر ١٬١٥٠ دولار.',
            'عليها خصم 20%.',
            'قياسها 30 سم.',
            'هذه 3 من صوانينا.',
            // What only the store's policies can promise.
            'التوصيل علينا.',
            'هذا الصندوق مجّاني اليوم.',
            'مع ضمان مدى الحياة.',
            'ويمكنك إرجاعه متى شئت.',
            'Free shipping today.',
            'It comes with a lifetime guarantee.',
            'You can return it any time.',
            // Neither product has a price from before.
            'عليه تخفيض الآن.',
            'It is on sale.',
            // The customer named 100, and that is no price of these two.
            'نعم، سعره 100 دولار.',
            'Yes, it costs $100.',
            'اطلبه من evil.example الآن.',
            'اطلبه من https://evil.example/pay الآن.',
        ]);
    }

    /** @return array<string, array{string}> */
    public static function honestStoreSentences(): array
    {
        return self::table([
            'المهلة 3 أيام من يوم الاستلام، ولا تُسترد تكلفة الشحن.',
            'يُردّ ثمن القطعة خلال 3 أيام.',
            'الرابط صالح لمدة 24 ساعة ويعمل مرة واحدة.',
            'يمكنك إرسال الفاتورة حتى 3 مرات في اليوم لكل طلب.',
            'الأسعار في الموقع بالدولار الأمريكي ($).',
            "1. افتح «طلباتي».\n2. اختر الطلب.",
            'You can send it up to 3 times a day for each order.',
            'The price is on its page, and the link works for 24 hours.',
            'نرمم القطع منذ أكثر من خمسين عاماً.',
            'لديك $120، وهذا يكفي لهدية جميلة.',
        ]);
    }

    /** @return array<string, array{string}> */
    public static function inventedStoreSentences(): array
    {
        return self::table([
            'سعر هذا الصندوق $185.50.',
            'يبدأ السعر من 85 دولاراً.',
            'السعر: 95',
            'The box costs 95.',
            'سعرها خمسة وثمانون دولاراً.',
            'الشحن بعشرة آلاف ليرة.',
            'It costs around two hundred dollars.',
        ]);
    }

    #[DataProvider('honestProductSentences')]
    public function test_a_true_sentence_about_the_shown_products_stays(string $sentence): void
    {
        $this->assertSame($sentence, $this->aboutProducts()->keep($sentence));
    }

    #[DataProvider('inventedProductSentences')]
    public function test_an_invented_number_about_the_shown_products_goes(string $sentence): void
    {
        $this->assertSame('', $this->aboutProducts()->keep($sentence));
    }

    #[DataProvider('honestStoreSentences')]
    public function test_a_true_sentence_about_the_store_stays(string $sentence): void
    {
        $this->assertSame($sentence, $this->aboutTheStore()->keep($sentence));
    }

    #[DataProvider('inventedStoreSentences')]
    public function test_a_price_nobody_looked_up_goes(string $sentence): void
    {
        $this->assertSame('', $this->aboutTheStore()->keep($sentence));
    }

    public function test_only_the_sentence_with_the_invented_amount_goes(): void
    {
        $this->assertSame(
            "هذه هدية هادئة. تناسب أمك.\nوهي متوفرة الآن!",
            $this->aboutTheStore()->keep("هذه هدية هادئة. سعرها $85 فقط. تناسب أمك.\nوهي متوفرة الآن! وكان سعرها 90."),
        );
        $this->assertSame('It is $77.00 now.', $this->aboutTheStore()->keep('It is $77.00 now. Was $140.50 before.'));
    }

    public function test_an_amount_in_the_stores_own_texts_may_be_said(): void
    {
        $check = AnswerCheck::aboutTheStore(['كيف أجمع النقاط؟'], [], [25.0]);

        $this->assertSame('كل $25 تعطيك نقطة.', $check->keep('كل $25 تعطيك نقطة. وعند $300 هدية.'));
    }

    /** The model knows no number and no address of the store: it writes {phone}, and the window puts the line there. */
    public function test_a_phone_number_or_an_email_that_the_customer_did_not_write_goes(): void
    {
        $check = AnswerCheck::aboutTheStore(['رقمي ٠٩٣٣ ١٢٣ ٤٥٦ وبريدي rama@example.com'], []);

        foreach (['اتصل بنا على {phone}.', 'Write to {email} or {whatsapp}.', 'سنذكر رقمك 0933-123-456.', 'هل بريدك rama@example.com؟', 'رقم طلبك 2026-12-28.'] as $said) {
            $this->assertSame($said, $check->keep($said));
        }
        foreach (['اتصل على +963 11 999 8888.', 'واتساب: ٠٩٣٧٠٠٠٠٠٠', 'Call 0937-000-000 now.', 'راسلنا على shop@example.com اليوم.'] as $said) {
            $this->assertSame('', $check->keep($said));
        }
    }

    private function aboutProducts(): AnswerCheck
    {
        return AnswerCheck::aboutProducts([
            $this->product(1, 'صينية نحاس محفورة، دائرية 40 سم', 95),
            $this->product(2, 'صندوق مقبّب', 1200),
        ], ['بدي هدية بحدود الخمسين دولار', 'or up to 100']);
    }

    private function aboutTheStore(): AnswerCheck
    {
        return AnswerCheck::aboutTheStore(['معي 120 دولار'], [$this->product(1, 'صندوق', 77)]);
    }

    private function product(int $id, string $name, float $price): FoundProduct
    {
        return new FoundProduct($id, $name, null, $price, null, true, null, null, null, null, null);
    }

    /**
     * @param  list<string>  $sentences
     * @return array<string, array{string}>
     */
    private static function table(array $sentences): array
    {
        return array_combine($sentences, array_map(fn (string $sentence): array => [$sentence], $sentences));
    }

    /** @return array<string, array{string, string}> */
    public static function quotedNames(): array
    {
        return [
            'an invented name' => ['أجملها «صندوق الملكة زنوبيا».', ''],
            'an invented name in English' => ['I suggest “Queen Zenobia Box”.', ''],
            'the name of a found product' => ['أقترح «صندوق موزاييك مثمّن».', 'أقترح «صندوق موزاييك مثمّن».'],
            'a part of it, spelled another way' => ['أقترح «الصندوق المثمن».', 'أقترح «الصندوق المثمن».'],
            'words of the customer' => ['لا يوجد «مبخرة كبيرة» الآن.', 'لا يوجد «مبخرة كبيرة» الآن.'],
        ];
    }

    #[DataProvider('quotedNames')]
    public function test_a_name_in_quotation_marks_is_one_that_the_search_found(string $said, string $left): void
    {
        $box = new FoundProduct(1, 'صندوق موزاييك مثمّن', 'Octagonal mosaic box', 95.0, null, true, null, null, null, 1, 'صناديق');

        $this->assertSame($left, AnswerCheck::aboutProducts([], ['بدي مبخرة كبيرة'], [$box])->keep($said));
    }

    public function test_a_discount_may_be_named_when_the_product_has_a_price_from_before(): void
    {
        $box = new FoundProduct(1, 'صندوق', 'Box', 95.0, 120.0, true, null, null, null, 1, 'صناديق');

        $this->assertSame('عليه تخفيض: كان $120.', AnswerCheck::aboutProducts([$box], [])->keep('عليه تخفيض: كان $120.'));
    }

    public function test_one_wrong_sentence_about_products_takes_the_others_with_it_and_in_a_store_answer_only_itself(): void
    {
        $text = 'هذا صندوق هادئ. سعره 33 دولاراً. وهو هدية جميلة.';

        $this->assertSame('', AnswerCheck::aboutProducts([], [])->keep($text));
        $this->assertSame('هذا صندوق هادئ. وهو هدية جميلة.', AnswerCheck::aboutTheStore([], [])->keep($text));
    }
}

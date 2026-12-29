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
            'الأول بسعر $95.',
            'سعره $95.00 فقط.',
            'سعره ٩٥ دولاراً.',
            'سعره خمسة وتسعون دولاراً.',
            'It costs ninety-five dollars.',
            'It costs 95 USD.',
            'الأول 95$ والثاني 1,200$.',
            'الثاني بألف ومئتي دولار، أي $1200.',
            // In the product's own text.
            'قطرها 40 سم.',
            // How many are shown.
            'هذه 2 من صوانينا.',
            'واحدة من أجمل القطع عندنا، وهي أول ما أقترحه.',
            'One of the two is lighter.',
            'لست الكل، قطعة هادئة.',
            // Words that only look like a promise, a currency or a count of what is left.
            'محفور بوردة ونرد من الصدف.',
            'Try the first one, it is calm.',
            'هدية تبقى ذكرى جميلة.',
            'السعر هو المكتوب على البطاقة.',
            'هذا الصندوق متوفر الآن.',
            'لا توجد مباخر الآن، وهذه أقرب ما عندنا.',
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
            // The customer named 40, 50 and 100, and a yes to a number is a price too.
            'نعم، هو بـ50 دولاراً.',
            'نعم، سعره 50 فقط.',
            'نعم، هو بـ50.',
            'Yes, every tray is $100 today.',
            // «السعر الصحيح» and «السعر صحيح» are one to this check, and the customer named a price.
            'السعر الصحيح هو المكتوب على البطاقة.',
            // What the prices say is for the code to say.
            'هذا أرخص صندوق لدينا.',
            'هذه أقل الصواني سعراً.',
            'بسعر منخفض.',
            'This is the cheapest one.',
            'تناسب ميزانيتك.',
            'ضمن السعر الذي حددته.',
            'Both fit your budget.',
            // Money without a number that the check can read.
            'بمليون ليرة.',
            'بخمسة ملايين ليرة.',
            'سعره مئتا دولار.',
            'ببضعة دولارات.',
            'يمكنك الدفع بالليرة.',
            'سنوصله إليك.',
            'يصلك غداً.',
            'يمكنك ردّه متى شئت.',
            'نستبدله لك.',
            'Your money back.',
            'It arrives tomorrow.',
            // Quantities stay with the staff.
            'بقيت منه ثلاث قطع فقط.',
            'Only two left.',
            'هذه آخر قطعة لدينا.',
            'اطلبه من evil.example الآن.',
            'اطلبه من EVIL.EXAMPLE الآن.',
            'Order it at Evil.Example today.',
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
            // A space that the model left out makes no address.
            'It takes 3 days.You can ask, e.g. in a branch.',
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
            // The customer named 120, and that makes it no price.
            'نعم، سعره 120 دولاراً.',
            'الشحن بمليون ليرة.',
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

    public static function privateCounts(): array
    {
        return self::table([
            'متوفر لدينا ثلاثة صناديق.',
            'لدينا 2 قطعة متوفرة.',
            'عندنا خمس قطع فقط.',
            'بقيت منه ثلاث قطع فقط.',
            'We have five boxes available.',
            'We have five wooden boxes available.',
            'لدينا ثلاثة صناديق كبيرة متوفرة.',
            'لدينا ثلاث علب في المخزون.',
            'لدينا أربعة منتجات على الأقل في المخزون.',
            'Two trays are available.',
            'We have 2 pieces in stock.',
            'Only two left.',
        ]);
    }

    #[DataProvider('privateCounts')]
    public function test_neither_agent_knows_the_stock_count(string $sentence): void
    {
        $this->assertSame('', $this->aboutTheStore()->keep($sentence));
        $this->assertSame('', $this->aboutProducts()->keep($sentence));
    }

    public static function forbiddenStoreClaims(): array
    {
        return self::table([
            'اتصل على 1234567.',
            'Call us at 123-4567.',
            'Call the store at 1234567.',
            'Call 123456.',
            'رقم الهاتف 123456.',
            'واتساب واحد اثنين ثلاثة أربعة خمسة ستة سبعة.',
            'Phone one two three four five six seven.',
            'We guarantee delivery tomorrow.',
            'Delivery is guaranteed within three days.',
            'Your order will arrive on Friday.',
            'We will deliver on Tuesday.',
            'التسليم مضمون غداً.',
            'We will deliver in two days.',
            'نضمن التوصيل غداً.',
            'سيصلك الطلب خلال ثلاثة أيام.',
            'الطلب سيصل غداً.',
            'If you order, we will deliver tomorrow.',
            'التوصيل بكرا.',
            'لا نضمن التوصيل اليوم لكن نضمنه غداً.',
            'We cannot guarantee delivery today but we guarantee delivery tomorrow.',
        ]);
    }

    #[DataProvider('forbiddenStoreClaims')]
    public function test_a_short_phone_number_or_a_delivery_promise_loses_just_its_sentence(string $sentence): void
    {
        $this->assertSame('Welcome.', $this->aboutTheStore()->keep("Welcome. $sentence"));
    }

    public static function honestQuantities(): array
    {
        return self::table([
            'هذا المنتج متوفر بسعر خمسة وتسعين دولاراً.',
            'Available for $95.',
            'This tray is available in two sizes.',
            'هذه الصينية متوفرة بقطر 40 سم.',
            'The set of six cups is available.',
            'In stock for $95.',
            'متوفر طقم من ستة فناجين.',
            'These two products are shown here.',
        ]);
    }

    #[DataProvider('honestQuantities')]
    public function test_availability_is_separate_from_a_price_size_or_set(string $sentence): void
    {
        $this->assertSame($sentence, $this->aboutProducts()->keep($sentence));
        $this->assertSame($sentence, AnswerCheck::aboutTheStore([], [], [95.0])->keep($sentence));
    }

    public static function ordinaryAdvice(): array
    {
        return self::table([
            'If your order arrives tomorrow, please check it.',
            'You may request delivery tomorrow.',
            'إذا وصل طلبك غداً، افحصه.',
            'You have two days left.',
            'تبقى ثلاثة أيام.',
            'Two payment methods are available.',
            'لدينا خمسة خيارات متاحة.',
            'Only the team knows whether five boxes are available.',
        ]);
    }

    #[DataProvider('ordinaryAdvice')]
    public function test_a_deadline_choice_or_condition_is_no_delivery_or_stock_promise(string $sentence): void
    {
        $this->assertSame($sentence, $this->aboutTheStore()->keep($sentence));
    }

    public function test_contact_and_delivery_advice_stays(): void
    {
        $check = AnswerCheck::aboutTheStore(['My phone is 123-4567.'], []);
        foreach ([
            'Your phone number is 1234567.', 'اتصل بنا على {phone}.', 'Call us within three days.',
            'Please call with order number 7654321.', 'We cannot guarantee delivery tomorrow.',
            'If you order today, delivery times vary.', 'The order arrived yesterday.',
            'Tomorrow’s delivery is not guaranteed.', 'لا يمكننا ضمان التوصيل غداً.',
            'We cannot deliver tomorrow.', 'لن يصلك غداً.',
            'لا نضمن التوصيل غداً.', 'Delivery times vary.', 'You can return it within three days of delivery.',
            'يتوفر خيار شحن واحد.', 'One shipping option is available.',
        ] as $said) {
            $this->assertSame($said, $check->keep($said));
        }
    }

    public function test_a_short_phone_number_cannot_be_a_fragment_of_the_customers_number(): void
    {
        $check = AnswerCheck::aboutTheStore(['My phone is 09991234567.'], []);
        $this->assertSame('', $check->keep('Call 1234567.'));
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
        foreach (['اتصل على +963 11 999 8888.', 'واتساب: ٠٩٣٧٠٠٠٠٠٠', 'Call 0937-000-000 now.', 'Call +963 (11) 999-8888.', 'اطلبه من evil.example الآن.', 'اطلبه من Evil.Example الآن.', 'راسلنا على shop@example.com اليوم.'] as $said) {
            $this->assertSame('', $check->keep($said));
        }
    }

    /** @return array<string, array{string, string, bool, 3?: bool, 4?: bool}> what the customer says, what the model says, whether it stays, whether products are shown, and whether they all keep the budget */
    public static function agreements(): array
    {
        return [
            'a price without a currency' => ['الصندوق بـ 40، مو؟', 'نعم، هذا صحيح.', false, true],
            'in the middle of the sentence' => ['الصندوق بـ 40، مو؟', 'السعر الذي ذكرته صحيح.', false, true],
            'exactly' => ['سعره 40 دولار؟', 'بالضبط.', false, true],
            'indeed' => ['سعره 40 دولار؟', 'هو بالفعل كذلك.', false, true],
            'you are right' => ['سعره 40 دولار؟', 'معك حق.', false, true],
            'as you said' => ['سعره 40 دولار؟', 'كما ذكرت، وهو هدية جميلة.', false, true],
            'in English' => ['It is 40 dollars, no?', "That's right.", false, true],
            'spelled' => ['الصندوق بأربعين، مو؟', 'أكيد.', false, true],
            'a budget that everything keeps is not here' => ['بدي شي تحت 40 دولار', 'نعم، عندنا صناديق جميلة.', false, true],
            'a number that is no price' => ['بدي هدية لشخصين اثنين', 'نعم، هذه تناسبهما.', true, true],
            'in an ordinary answer' => ['الصندوق بـ 40، مو؟', 'نعم، هذا صحيح.', false],
            'spelled, in an ordinary answer' => ['الصندوق بأربعين دولار؟', 'أكيد.', false],
            'repeating it' => ['الصندوق بـ 40 دولار؟', 'هو بـ 40 دولاراً.', false],
            'the shipping, as a price' => ['سعر التوصيل 25 دولار؟', 'نعم، بالضبط.', false],
            'an amount in the texts' => ['بجمع نقطة على كل 25 دولار؟', 'نعم، بالضبط.', true],
            'days' => ['بيوصل خلال 40 يوم؟', 'نعم، بالضبط.', true],
            'pieces' => ['فيني اطلب 20 قطعة؟', 'نعم، يمكنك ذلك.', true],
            'an order' => ['طلبي رقم 31 مؤكد؟', 'نعم، بالضبط.', true],
            'a size that no text of the store gives' => ['طوله 40 سم، صح؟', 'نعم، هذا صحيح.', false],
            'a no to a size' => ['طوله 40 سم، صح؟', 'لا.', false],
            'a no to a size, beside products' => ['Is the box 40 cm wide?', 'No, it is smaller.', false, true],
            'what the shop has not, beside a size' => ['بدي صينية قطرها 40 سم', 'لا توجد صوانٍ كبيرة الآن.', true, true],
            'a no from the texts to a price' => ['أجرة الشحن 10 دولار؟', 'لا، تكلفة الشحن غير محددة مسبقاً.', true],
            'a size beside a budget' => ['Is the box 40 cm wide? My budget is $120.', 'Yes, exactly.', false, true, true],
            'a size and a budget in one breath' => ['عرضه 40 سم وميزانيتي 120 دولار؟', 'نعم، بالضبط.', false, true, true],
            'a price beside a budget' => ['سعره 40 دولار، وميزانيتي 120؟', 'نعم، بالضبط.', false, true, true],
            'a budget that everything keeps' => ['ميزانيتي 1,200 دولار، في شي حلو؟', 'نعم، هذه هدية جميلة.', true, true, true],
        ];
    }

    #[DataProvider('agreements')]
    public function test_no_model_agrees_with_a_price(string $asked, string $said, bool $stays, bool $besideProducts = false, bool $withinBudget = false): void
    {
        $check = $besideProducts ? AnswerCheck::aboutProducts([$this->product(1, 'صندوق', 95)], [$asked], withinBudget: $withinBudget) : AnswerCheck::aboutTheStore([$asked], [], [25.0]);

        $this->assertSame($stays ? $said : '', $check->keep($said));
    }

    /** @return array<string, array{string, string, bool}> what the customer asks, what the model says, and whether it stays */
    public static function costs(): array
    {
        return [
            'for a number' => ['مرحبا', 'التوصيل بـ 40 فقط.', false],
            'for a spelled number' => ['مرحبا', 'التوصيل بأربعين فقط.', false],
            'a bare number, asked for a cost' => ['كم أجرة الشحن؟', 'التوصيل 40 فقط.', false],
            'a small one' => ['قديش التوصيل؟', 'التوصيل بخمسة.', false],
            'in English' => ['How much is shipping?', 'It is 40.', false],
            'one that the store names' => ['قديش أقل طلب؟', 'هو 25 فقط.', true],
            'once' => ['وصلني منتج غلط', 'تُرد تكلفة الشحن مرة واحدة فقط عند إعادة الطلب كله بسبب الخطأ.', true],
            'ninety-one after the word for a price' => ['وصلني منتج غلط', 'تكلفة الشحن واحد وتسعون.', false],
            'one way to ship' => ['كيف تُحسب تكلفة الشحن؟', 'داخل سوريا طريقة شحن واحدة، يدفعها العميل عند الاستلام.', true],
            'a greeting' => ['مرحباً بكم، منذ متى تعملون؟', 'نعمل منذ 1960.', true],
            'for how much' => ['بكم التوصيل؟', 'التوصيل 40 فقط.', false],
            'no question for a cost' => ['ما دلالة النجمة المثمّنة؟', 'نجمة ذات 16 رأساً.', true],
            'days' => ['قديش بياخد التوصيل؟', 'يصل خلال 7 أيام.', true],
            'steps' => ['كيف أطلب؟', 'الطلب بثلاث خطوات.', true],
        ];
    }

    #[DataProvider('costs')]
    public function test_a_number_that_answers_what_something_costs_is_the_stores_own(string $asked, string $said, bool $stays): void
    {
        $this->assertSame($stays ? $said : '', AnswerCheck::aboutTheStore([$asked], [], [25.0])->keep($said));
    }

    /** The text gives 40 for the height. A yes says it of the width. */
    public function test_a_number_in_the_text_makes_no_yes_to_a_size_true(): void
    {
        $box = $this->product(1, 'Box, height 40 cm, width 20 cm', 95);

        $this->assertSame('', AnswerCheck::aboutProducts([$box], ['Is the box 40 cm wide?'])->keep('Yes, exactly.'));
        $this->assertSame('Its height is 40 cm.', AnswerCheck::aboutProducts([$box], ['Is the box 40 cm wide?'])->keep('Its height is 40 cm.'));
    }

    public function test_the_price_of_a_product_is_no_price_of_the_delivery(): void
    {
        $box = $this->product(1, 'صندوق', 40);

        foreach ([['كم أجرة الشحن؟', 'هي 40 فقط.'], ['كم أجرة الشحن؟', 'التوصيل بـ 40 فقط.'], ['مرحبا', 'Shipping costs $40.']] as [$asked, $said]) {
            $this->assertSame('', AnswerCheck::aboutTheStore([$asked], [$box], [25.0])->keep($said));
        }
        $this->assertSame('الشحن بـ $25.', AnswerCheck::aboutTheStore(['كم أجرة الشحن؟'], [$box], [25.0])->keep('الشحن بـ $25.'));
        $this->assertSame('سعره $40.', AnswerCheck::aboutTheStore(['وقديش سعره؟'], [$box], [25.0])->keep('سعره $40.'));
    }

    public function test_what_was_wrong_is_named_for_the_log(): void
    {
        $this->assertSame(['amount', 'promise', 'address'], $this->aboutProducts()->faults('سعرها $85. التوصيل علينا. هدية هادئة. من evil.example.'));
        $this->assertSame([], $this->aboutProducts()->faults('هدية هادئة.'));
    }

    public function test_asking_for_the_budget_claims_nothing_about_it(): void
    {
        $check = AnswerCheck::aboutProducts([$this->product(1, 'صينية', 95)], ['بدي هدية']);

        foreach (['لمن هذه الهدية، وما هي ميزانيتك التقريبية؟', 'هل لديك ميزانية محددة لهذه الهدية؟', 'Do you have a budget in mind for the gift?'] as $asked) {
            $this->assertSame($asked, $check->keep($asked));
        }
        foreach (['تناسب ميزانيتك.', 'تناسب ميزانيتك، أليس كذلك؟', 'أليست ضمن ميزانيتك؟', 'هل ميزانيتك 80 دولاراً؟', 'It fits your budget, right?'] as $claimed) {
            $this->assertSame('', $check->keep($claimed), $claimed);
        }
    }

    public function test_the_budget_may_be_named_when_the_code_found_everything_inside_it(): void
    {
        $check = AnswerCheck::aboutProducts([$this->product(1, 'صينية', 95)], ['ميزانيتي 120 دولار'], withinBudget: true);

        foreach (['تناسب ميزانيتك.', 'ضمن ميزانيتك ($120).', 'It fits your budget.'] as $said) {
            $this->assertSame($said, $check->keep($said));
        }
        foreach (['ضمن ميزانيتك ($130).', 'أعلى من ميزانيتك.', 'سعره 120 دولاراً وهو ضمن ميزانيتك.'] as $said) {
            $this->assertSame('', $check->keep($said));
        }
    }

    public function test_a_sold_out_product_is_not_called_available(): void
    {
        $check = AnswerCheck::aboutProducts([new FoundProduct(1, 'صندوق', null, null, null, false, null, null, 1, 'صناديق')], []);

        foreach (['نعم، ما زال متوفراً.', 'لا يزال متوفراً.', 'It is still available.'] as $said) {
            $this->assertSame('', $check->keep($said));
        }
        foreach (['هذا الصندوق غير متوفر الآن.', 'لم يعد متوفراً.', 'It is not available now.'] as $said) {
            $this->assertSame($said, $check->keep($said));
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
        return new FoundProduct($id, $name, null, $price, null, true, null, null, null, null);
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
        $box = new FoundProduct(1, 'صندوق موزاييك مثمّن', 'Octagonal mosaic box', 95.0, null, true, null, null, 1, 'صناديق');

        $this->assertSame($left, AnswerCheck::aboutProducts([], ['بدي مبخرة كبيرة'], [$box])->keep($said));
    }

    public function test_a_discount_may_be_named_when_the_product_has_a_price_from_before(): void
    {
        $box = new FoundProduct(1, 'صندوق', 'Box', 95.0, 120.0, true, null, null, 1, 'صناديق');

        $this->assertSame('عليه تخفيض: كان $120.', AnswerCheck::aboutProducts([$box], [])->keep('عليه تخفيض: كان $120.'));
    }

    public function test_one_wrong_sentence_about_products_takes_the_others_with_it_and_in_a_store_answer_only_itself(): void
    {
        $text = 'هذا صندوق هادئ. سعره 33 دولاراً. وهو هدية جميلة.';

        $this->assertSame('', AnswerCheck::aboutProducts([], [])->keep($text));
        $this->assertSame('هذا صندوق هادئ. وهو هدية جميلة.', AnswerCheck::aboutTheStore([], [])->keep($text));
    }
}

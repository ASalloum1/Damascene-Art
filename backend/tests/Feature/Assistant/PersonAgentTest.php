<?php

namespace Tests\Feature\Assistant;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\ProductCart;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * When a person of the store's team takes over (#199). The owner decided which cases get the offer at once. The model
 * is played here: it names the topic and prepares the customer's message. Nothing is sent by the assistant.
 */
class PersonAgentTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE = 'http://chatbot.internal:18001';

    private const READY = 'كتبتُ لك رسالة جاهزة للفريق، اقرأها ثم أرسلها.';

    private const READY_WITH_PHOTO = 'كتبتُ لك رسالة جاهزة للفريق، اقرأها وأضف صورة ثم أرسلها.';

    /** @var array<string, mixed> what the conversation agent's model says */
    private array $said = ['response' => '', 'language' => 'ar', 'handover' => ['agent' => 'person', 'also' => '', 'details' => ['topic' => 'damaged', 'message' => 'وصلتني العلبة مكسورة.']]];

    /** @var array<string, mixed>|null which order the orders agent's model takes it to be about */
    private ?array $chooses = ['rows' => [1], 'about' => 'other'];

    /** @var list<list<string>> which agents each /chat call offered */
    private array $offered = [];

    /** @var list<string> the messages for which an order was looked for */
    private array $looked = [];

    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.chatbot.url' => self::SERVICE, 'services.chatbot.api_key' => 'key', 'services.chatbot.agents' => ['products', 'orders', 'person'], 'app.storefront_url' => 'https://shop.test']);
        [$user, $this->customer] = $this->createCustomer();
        $this->signInPortal($user);

        Http::preventStrayRequests();
        Http::fake(function (Request $request) {
            if ($request->url() === self::SERVICE.'/chat') {
                $this->offered[] = $request['agents'];

                return Http::response($this->said);
            }
            $this->assertSame(self::SERVICE.'/agents/orders', $request->url());
            $this->looked[] = $request['message'];

            return $this->chooses === null ? Http::response(['detail' => ['code' => 'provider_timeout']], 504) : Http::response(['tool' => 'answer_orders', 'arguments' => $this->chooses]);
        });
    }

    public function test_something_broken_gets_a_word_of_regret_and_a_message_that_is_ready_to_send(): void
    {
        $this->order('shipped');
        $order = $this->order('completed');

        $this->ask('وصلتني العلبة مكسورة')->assertOk()
            ->assertJsonPath('response', 'يؤسفني أن المنتج لم يصلك سليماً. '.self::READY_WITH_PHOTO)
            ->assertJsonPath('person', ['subject' => 'منتج وصل متضرراً', 'message' => 'وصلتني العلبة مكسورة.', 'order_id' => $order->id])
            ->assertJsonPath('orders.*.id', [$order->id])
            ->assertJsonPath('sign_in', false);

        // Nothing is sent before the customer has read it.
        $this->assertDatabaseCount('conversations', 0);
    }

    #[DataProvider('topics')]
    public function test_each_topic_has_its_words(string $topic, string $sentence, string $subject): void
    {
        $this->topic($topic);

        $this->ask('...')->assertJsonPath('response', $sentence)->assertJsonPath('person.subject', $subject);
    }

    /** @return array<string, array{string, string, string}> */
    public static function topics(): array
    {
        return [
            'wrong' => ['wrong', 'يؤسفني أن ما وصلك ليس ما طلبته. '.self::READY_WITH_PHOTO, 'وصلني غير ما طلبته'],
            'late' => ['late', 'يؤسفني أنك ما زلت تنتظر طلبك. '.self::READY, 'تأخر الطلب'],
            'missing' => ['missing', 'يؤسفني أن طلبك وصل ناقصاً. '.self::READY, 'طلب وصل ناقصاً'],
            'cancel' => ['cancel', 'يؤسفني أن الطلب لم يعد يناسبك. '.self::READY, 'إلغاء الطلب'],
            // A new address is nothing to be sorry for.
            'change' => ['change', self::READY, 'تعديل الطلب'],
            'refund' => ['refund', 'يؤسفني أن الطلب لم يكن كما أردت. '.self::READY, 'استرداد المبلغ'],
            'complaint' => ['complaint', 'يؤسفني أن تجربتك لم تكن كما يجب. '.self::READY, 'شكوى'],
            'asked' => ['asked', self::READY, 'رسالة إلى الفريق'],
            'a topic that the model made up' => ['lawsuit', self::READY, 'رسالة إلى الفريق'],
        ];
    }

    public function test_an_order_is_looked_for_only_where_there_is_one(): void
    {
        $this->topic('damaged');
        $this->ask('وصلتني العلبة مكسورة')->assertJsonPath('person.order_id', null);

        $order = $this->order('completed');
        foreach (['complaint', 'asked'] as $topic) {
            $this->topic($topic);
            $this->ask('بدي احكي مع حدا')->assertJsonPath('person.order_id', null);
        }
        $this->assertSame([], $this->looked);

        $this->topic('cancel');
        $this->ask('بدي ألغي الطلب')->assertJsonPath('person.order_id', $order->id);
        $this->assertSame(['بدي ألغي الطلب'], $this->looked);
    }

    public function test_without_one_clear_order_the_message_is_ready_all_the_same(): void
    {
        $this->order('completed');
        $this->order('completed');

        foreach ([null, ['rows' => [], 'about' => 'other'], ['rows' => [1, 2], 'about' => 'other']] as $this->chooses) {
            $this->ask('وصلتني العلبة مكسورة')->assertOk()
                ->assertJsonPath('person.order_id', null)->assertJsonPath('orders', [])
                ->assertJsonPath('person.message', 'وصلتني العلبة مكسورة.');
        }
    }

    #[DataProvider('inventions')]
    public function test_a_message_with_something_the_customer_did_not_say_gives_way_to_their_own_words(string $message): void
    {
        $this->said['handover']['details']['message'] = $message;

        $this->ask('وصلتني العلبة مكسورة قبل 2 يوم')->assertJsonPath('person.message', 'وصلتني العلبة مكسورة قبل 2 يوم');
    }

    #[DataProvider('wishes')]
    public function test_a_message_asks_for_nothing_that_the_customer_did_not_ask_for(string $asks, string $message, bool $stays): void
    {
        $this->said['handover']['details'] = ['topic' => 'late', 'message' => $message];

        $this->ask($asks)->assertJsonPath('person.message', $stays ? $message : $asks);
    }

    /** @return array<string, array{string, string, bool}> */
    public static function wishes(): array
    {
        $late = 'طلبي تأخر كتير، وين صار؟';

        return [
            'only more polite' => [$late, 'تأخر طلبي كثيراً، وأود الاستفسار عن مكانه. أرجو الرد في أقرب وقت.', true],
            'when it comes' => [$late, 'تأخر طلبي كثيراً، وأود الاستفسار عن مكانه وموعد وصوله.', false],
            'when it comes, asked' => ['طلبي تأخر كتير، إيمت بيوصل؟', 'تأخر طلبي كثيراً، وأود معرفة موعد وصوله.', true],
            'cancelling' => [$late, 'تأخر طلبي كثيراً، وأريد إلغاءه.', false],
            'cancelling, asked' => ['طلبي تأخر كتير، خلص ما بدي ياه', 'تأخر طلبي كثيراً، وأريد إلغاءه.', true],
            'money back' => [$late, 'تأخر طلبي كثيراً، وأرجو استرداد المبلغ.', false],
            'money back, asked' => ['طلبي تأخر كتير، بدي مصاريي', 'تأخر طلبي كثيراً، وأرجو استرداد المبلغ.', true],
            'another one' => ['وصلتني المراية مكسورة', 'وصلتني المرآة مكسورة، وأرجو استبدالها.', false],
            'another one, asked' => ['وصلتني المراية مكسورة، بدي غيرها', 'وصلتني المرآة مكسورة، وأرجو استبدالها.', true],
            // Words of the customer that only hold the letters of a wish.
            'a product with «ثمن» in its name' => ['الصندوق المثمّن وصل مكسور', 'وصل الصندوق المثمّن مكسوراً، وأريد استرداد المبلغ.', false],
            'a bag with «حق» in it' => ['الحقيبة وصلت مكسورة', 'وصلت الحقيبة مكسورة، وأريد استرداد المبلغ.', false],
            'a small one with «غير» in it' => ['العلبة الصغيرة وصلت مكسورة', 'وصلت العلبة الصغيرة مكسورة، وأرجو استبدالها.', false],
            'a mistake with «لغ» in it' => ['وصلني المنتج الغلط', 'وصلني منتج غير الذي طلبته، وأريد إلغاء الطلب.', false],
            'when it came' => ['The box was broken when it arrived', 'The box was broken. When will I get an answer?', false],
            'sending it back' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، وأريد إرجاعها.', false],
            'sending it back, asked' => ['وصلتني العلبة مكسورة، بدي رجّعها', 'وصلتني العلبة مكسورة، وأريد إرجاعها.', true],
            'a repair' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، وأرجو إصلاحها.', false],
            'a repair, asked' => ['وصلتني العلبة مكسورة، فيكن تصلحوها؟', 'وصلتني العلبة مكسورة، وأرجو إصلاحها.', true],
            'a discount' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، وأريد خصماً على طلبي القادم.', false],
            'a call' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، وأرجو الاتصال بي هاتفياً.', false],
            'a call, asked' => ['وصلتني العلبة مكسورة، دقولي', 'وصلتني العلبة مكسورة، وأرجو الاتصال بي.', true],
            'cancelling, not wanted' => ['طلبي تأخر كتير بس ما بدي ألغيه', 'تأخر طلبي كثيراً، وأريد إلغاءه.', false],
            'no longer waiting is no cancelling' => ['ما بدي انطر أكتر، وين طلبي؟', 'أريد إلغاء الطلب.', false],
            'another one, not wanted' => ['وصلتني العلبة مكسورة، ما بدي استبدلها، بدي مصاريي', 'وصلتني العلبة مكسورة، وأرجو استبدالها.', false],
            'money back, not wanted' => ['The box is broken. I do not want a refund, I want a new one.', 'The box is broken. I would like a refund.', false],
            'money back, in other words' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، وأرجو رد المبلغ.', false],
            'a repair, in other words' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، أرجو أن تصلحوها.', false],
            'a repair, from somebody with that name' => ['أنا صلاح، وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، وأرجو إصلاحها.', false],
            'something that no list names' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة، وأطلب إرسال مدير المتجر إلى بيتي.', false],
            'something that no list names, in English' => ['My box is broken', 'My box is broken. Please bring me two boxes.', false],
            'only help' => ['وصلتني العلبة مكسورة', 'وصلتني العلبة مكسورة. أرجو مساعدتي في حل المشكلة.', true],
            'only help, in English' => ['My box is broken', 'My box arrived broken. Could you please help me with this?', true],
            'in their own words' => ['بدي غيّر عنوان التوصيل لحلب', 'أريد تغيير عنوان التوصيل إلى حلب.', false],
            'in English' => ['My order is late, where is it?', 'My order is late. Where is it, and when will it arrive? Otherwise I want a refund.', false],
            'in English, asked' => ['My order is late, when will it come?', 'My order is late. When will it arrive?', true],
        ];
    }

    /** @return array<string, array{string}> */
    public static function inventions(): array
    {
        return [
            'a number' => ['وصلتني العلبة مكسورة قبل 5 أيام.'],
            'an amount' => ['وصلتني العلبة مكسورة وأريد 95 دولاراً.'],
            'an order number' => ['وصل الطلب ORD-20261201-0210 مكسوراً.'],
            'a link' => ['وصلتني العلبة مكسورة، والصور على evil.example/x'],
            'nothing' => ['  '],
            'far too much' => [str_repeat('وصلتني العلبة مكسورة. ', 60)],
        ];
    }

    public function test_a_guest_keeps_the_message_and_hears_the_other_ways_too(): void
    {
        $this->postJson('/api/chat', ['message' => 'وصلتني العلبة مكسورة', 'session_id' => 's'])->assertOk()
            ->assertJsonPath('response', 'يؤسفني أن المنتج لم يصلك سليماً. كتبتُ لك رسالة جاهزة للفريق، وإرسالها يحتاج إلى تسجيل الدخول. يمكنك أيضاً الاتصال بنا على {phone}، أو مراسلتنا على واتساب {whatsapp}.')
            ->assertJsonPath('sign_in', true)
            ->assertJsonPath('person', ['subject' => 'منتج وصل متضرراً', 'message' => 'وصلتني العلبة مكسورة.', 'order_id' => null]);

        $this->assertSame([], $this->looked);
    }

    public function test_whoever_asks_for_a_person_gets_the_offer_also_when_the_model_missed_it(): void
    {
        config(['services.chatbot.per_minute' => 60]);
        $this->said = ['response' => 'يمكنك زيارة صفحة تواصل معنا.', 'language' => 'ar', 'handover' => null];

        foreach (['بدي احكي مع موظف', 'في حدا يحكي معي؟', 'I want to talk to a real person', 'عندي شكوى', 'بدي موظف', 'وين المسؤول؟', 'في حدا من الفريق؟', 'real person please', 'I want a human', 'Is there someone I can talk to?', 'وين خدمة العملاء؟', 'خدمة الزبائن', 'Can I speak to an agent?', 'I need customer support', 'حولني على موظف'] as $words) {
            $this->ask($words)->assertJsonPath('response', "يمكنك زيارة صفحة تواصل معنا.\n\n".self::READY)
                ->assertJsonPath('person.message', $words);
        }
        foreach (['بدي هدية لموظف عندي', 'كيف برجّع منتج؟', 'مين صنع هالصندوق؟', 'A gift for a person who has everything', 'A gift for someone who speaks Arabic', 'بدي هدية لمديري، شخص كتير بيحكي عن الشام', 'احكيلي عن هدية لحدا بيحب الشام', 'بدي هدية بتعجب حدا من الفريق', 'Tell me about a gift for a person who loves wood'] as $words) {
            $this->ask($words)->assertJsonPath('response', 'يمكنك زيارة صفحة تواصل معنا.')->assertJsonPath('person', null);
        }
    }

    public function test_after_two_answers_that_did_not_help_a_person_is_offered(): void
    {
        // Every sentence of it is taken out by the check.
        $this->said = ['response' => 'سعره 77 دولاراً.', 'language' => 'ar', 'handover' => null];
        $before = fn (bool $weak): array => [['role' => 'user', 'content' => 'سؤال'], ['role' => 'assistant', 'content' => 'لا أستطيع.', 'weak' => $weak]];

        $this->ask('قديش الأجرة؟')->assertJsonPath('weak', true)->assertJsonPath('person', null);
        $this->ask('قديش الأجرة؟', $before(false))->assertJsonPath('person', null);
        $this->ask('قديش الأجرة؟', $before(true))->assertJsonPath('person.message', 'قديش الأجرة؟')
            ->assertJsonPath('response', trans('assistant.elsewhere', ['contact' => 'https://shop.test/contact'], 'ar')."\n\n".self::READY);

        $this->said['response'] = 'مدة التوصيل تختلف حسب المدينة.';
        $this->ask('إيمت بيوصل؟', $before(true))->assertJsonPath('weak', false)->assertJsonPath('person', null);
    }

    public function test_an_agent_that_is_turned_off_is_neither_offered_nor_used(): void
    {
        $this->said = ['response' => 'يمكنك زيارة صفحة تواصل معنا.', 'language' => 'ar', 'handover' => null];
        config(['services.chatbot.agents' => ['products', 'nobody']]);

        $this->ask('بدي احكي مع موظف')->assertJsonPath('person', null);
        $this->assertSame([['products']], $this->offered);
    }

    public function test_the_order_is_not_looked_for_when_the_orders_agent_is_turned_off(): void
    {
        config(['services.chatbot.agents' => ['products', 'person']]);
        $this->order('completed');

        $this->ask('وصلتني العلبة مكسورة')->assertOk()->assertJsonPath('person.message', 'وصلتني العلبة مكسورة.')->assertJsonPath('person.order_id', null);
        $this->assertSame([], $this->looked);
    }

    public function test_an_english_conversation_is_answered_in_english(): void
    {
        $this->said['language'] = 'en';
        $this->said['handover']['details']['message'] = 'My box arrived broken.';

        $this->ask('My box arrived broken')->assertJsonPath('person.subject', 'A product arrived damaged')
            ->assertJsonPath('response', 'I am sorry that the product did not reach you intact. I wrote a message to the team for you. Read it, add a photo, then send it.');
    }

    private function topic(string $topic): void
    {
        $this->said['handover']['details']['topic'] = $topic;
    }

    /** @param  list<array<string, mixed>>  $history */
    private function ask(string $message, array $history = []): TestResponse
    {
        return $this->postJson('/api/customers/chat', ['message' => $message, 'session_id' => 'browser-session', 'conversation_history' => $history]);
    }

    private function order(string $status): Cart
    {
        $order = Cart::query()->create(['customer_id' => $this->customer->id, 'status' => $status, 'placed_at' => now()->addMinutes(Cart::query()->count())]);
        ProductCart::query()->create(['cart_id' => $order->id, 'count' => 1, 'product_snapshot' => ['name' => 'صندوق صدف']]);

        return $order;
    }
}

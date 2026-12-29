<?php

namespace Tests\Feature\Assistant;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\ProductCart;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * When a person of the store's team takes over (#199). The owner decided which cases get the offer at once. The model
 * names the topic. Some replies also include an unsolicited draft to check that only the customer's words are used.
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
            ->assertJsonPath('person.subject', 'منتج وصل متضرراً: صندوق صدف')
            ->assertJsonPath('person.line_id', $order->productCarts()->value('id'))
            ->assertJsonPath('person.message', 'وصلتني العلبة مكسورة')
            ->assertJsonPath('person.order_id', $order->id)
            ->assertJsonPath('person.product_id', null)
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

    public function test_a_message_takes_only_the_one_visible_product_the_customer_means(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $box = $this->createProduct($store, 'Box');
        $tray = $this->createProduct($store, 'Tray');
        $shown = ['role' => 'assistant', 'content' => 'Here', 'products' => [$box->id, $tray->id]];
        $chosen = [...$shown, 'picture' => ['kind' => 'writing', 'product' => $tray->id]];
        $this->topic('asked');
        $this->ask('Hello', [$shown], $box->id)->assertJsonPath('person.product_id', $box->id);
        $this->ask('Hello', [[...$shown, 'products' => [$tray->id]]], $box->id)->assertJsonPath('person.product_id', null);
        $this->ask('Hello', [[...$shown, 'products' => [$tray->id]], ['role' => 'assistant', 'content' => 'Hi']], $box->id)->assertJsonPath('person.product_id', $box->id);
        $this->ask('Hello', [$shown])->assertJsonPath('person.product_id', null);
        $this->ask('Hello', [$chosen])->assertJsonPath('person.product_id', $tray->id);
        $this->topic('complaint');
        $this->ask('Hello', [[...$shown, 'products' => [$box->id]]])->assertJsonPath('person.product_id', $box->id);
        $this->topic('damaged');
        $this->ask('Hello', [], $box->id)->assertJsonPath('person.product_id', null);

        $this->said = ['response' => 'Hello', 'language' => 'en', 'handover' => null];
        $this->ask('I want a person', [], $tray->id)->assertJsonPath('person.product_id', $tray->id);
        $tray->update(['online_hidden' => true]);
        $this->ask('I want a person', [$shown])->assertJsonPath('person.product_id', null);
        $this->ask('I want a person', [$chosen], $tray->id)->assertJsonPath('person.product_id', null);
        $this->assertDatabaseCount('conversations', 0);
    }

    public function test_an_order_is_looked_for_only_where_there_is_one(): void
    {
        $this->topic('damaged');
        $this->ask('وصلتني العلبة مكسورة')->assertJsonPath('person.order_id', null);

        $this->order('completed');
        foreach (['complaint', 'asked'] as $topic) {
            $this->topic($topic);
            $this->ask('بدي احكي مع حدا')->assertJsonPath('person.order_id', null)->assertJsonPath('orders', null);
        }
        $this->assertSame([], $this->looked);

        $this->topic('cancel');
        $this->ask('بدي ألغي الطلب')->assertJsonPath('person.order_id', null);
        $order = $this->order('processing');
        $this->ask('بدي ألغي الطلب')->assertJsonPath('person.order_id', $order->id);
        $this->assertSame([], $this->looked);
    }

    public function test_the_latest_received_boxes_even_when_the_model_picks_only_the_newest(): void
    {
        $first = $this->order('completed');
        $second = $this->order('completed');
        $third = $this->order('completed');
        $first->update(['completed_at' => now()->addDay()]);
        $this->chooses = ['rows' => [1], 'kind' => 'صندوق'];
        foreach (range(1, 5) as $_) {
            $this->order('shipped');
        }
        $words = 'تذكرت انو من فترة اشتريت من عندكم صندوق ووصلني مكسور شو فينا نعمل بهل خصوص';
        $this->ask($words)->assertOk()
            ->assertJsonPath('response', 'يؤسفني أن المنتج لم يصلك سليماً. أيّ منتج تقصد؟')
            ->assertJsonPath('person.choice.topic', 'damaged')
            ->assertJsonPath('person.choice.rows.*.order_id', [$first->id, $third->id, $second->id])
            ->assertJsonPath('person.choice.rows.0.subject', 'منتج وصل متضرراً: صندوق صدف')
            ->assertJsonPath('person.choice.ready', self::READY_WITH_PHOTO)
            ->assertJsonPath('person.order_id', null)->assertJsonPath('person.message', $words);

        // A different word for the kind needs the model. Its one pick still cannot break the tie.
        $this->chooses = ['rows' => [1], 'kind' => 'علبة'];
        $this->ask('وصلتني علبة مكسورة')->assertJsonPath('person.choice.rows.*.order_id', [$first->id, $third->id, $second->id]);
        Http::assertSent(fn (Request $request) => $request->url() === self::SERVICE.'/agents/orders'
            && $request['choosing'] && count($request['orders']) === 3
            && array_keys($request['orders'][0]) === ['row', 'number', 'placed_on', 'stage', 'products']
            && $request['orders'][0]['products'] === [['name' => 'صندوق صدف', 'count' => 1, 'item' => 1]]);
    }

    public function test_an_order_number_a_day_a_name_or_the_last_order_can_identify_one(): void
    {
        $one = $this->order('completed');
        $one->update(['completed_at' => '2025-12-17 10:00:00']);
        $one->productCarts()->first()->update(['product_snapshot' => ['name' => 'صندوق مربع', 'english_name' => 'Square box']]);
        $this->order('completed');
        foreach (['وصلني مكسور '.ApiPresenter::orderNumber($one), 'يوم 2025-12-17', 'الصندوق المربع'] as $words) {
            $this->ask($words)->assertJsonPath('person.order_id', $one->id)->assertJsonPath('person.subject', 'منتج وصل متضرراً: صندوق مربع');
        }
        $this->ask('وصلني مكسور', [['role' => 'assistant', 'content' => 'هذا', 'orders' => [$one->id]]])->assertJsonPath('person.order_id', $one->id);
    }

    public function test_only_one_box_among_other_kinds_and_a_fully_returned_line(): void
    {
        $this->topic('wrong');
        $one = $this->order('completed');
        $tray = ProductCart::query()->create(['cart_id' => $one->id, 'count' => 1, 'product_snapshot' => ['name' => 'صينية', 'category_id' => 2]]);
        $returned = $this->order('completed');
        [, , $store] = $this->createStoreManagerWithStore();
        $now = ['created_at' => now(), 'updated_at' => now()];
        $unit = ['product_cart_id' => $returned->productCarts()->value('id'), 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'refundable_amount' => 20, ...$now];
        $visit = DB::table('customer_return_visits')->insertGetId(['cart_id' => $returned->id, 'store_id' => $store->id, 'status' => 'confirmed', ...$now]);
        $item = DB::table('customer_return_visit_items')->insertGetId([...$unit, 'customer_return_visit_id' => $visit, 'product_snapshot' => '{}', 'gross_unit_amount' => 20, 'reason' => 'customer_preference']);
        DB::table('customer_return_unit_acceptances')->insert([...$unit, 'customer_return_visit_item_id' => $item, 'store_id' => $store->id, 'accepted_at' => now()]);
        $this->ask('صندوق غير المطلوب')->assertJsonPath('person.order_id', $one->id)->assertJsonPath('person.subject', 'وصلني غير ما طلبته: صندوق صدف');
        $this->ask('غير المطلوب')->assertJsonPath('person.choice.rows.*.line_id', [$one->productCarts()->min('id'), $tray->id]);
    }

    public function test_kind_narrows_the_rows_but_failure_or_bad_choices_leave_the_latest_five(): void
    {
        $this->topic('missing');
        $one = $this->order('completed');
        foreach (range(1, 5) as $_) {
            ProductCart::query()->create(['cart_id' => $one->id, 'count' => 1, 'product_snapshot' => ['name' => 'Tray', 'category_id' => 2]]);
        }
        $this->order('completed');
        $this->ask('الصندوق ناقص')->assertJsonCount(2, 'person.choice.rows');
        foreach ([null, ['rows' => []], ['rows' => [999]]] as $this->chooses) {
            $this->ask('ناقص')->assertJsonCount(5, 'person.choice.rows')->assertJsonPath('person.order_id', null);
        }
    }

    public function test_orders_on_the_way_and_refunds(): void
    {
        $this->said['language'] = 'en';
        $one = $this->order('processing');
        $two = $this->order('shipped');
        $three = $this->order('completed');
        foreach (['late', 'change', 'cancel', 'refund'] as $topic) {
            $this->topic($topic);
            $this->ask('My order')->assertJsonPath('person.choice.rows.*.order_id', $topic === 'refund' ? [$three->id, $two->id, $one->id] : [$two->id, $one->id])
                ->assertJsonPath('person.choice.rows.0.line_id', null)->assertJsonPath('person.order_id', null)
                ->assertJsonFragment(['topic' => $topic]);
        }
    }

    public function test_the_model_can_translate_a_kind_but_cannot_invent_it_or_omit_a_purchase(): void
    {
        $this->order('completed')->productCarts()->first()->update(['product_snapshot' => ['name' => 'Tray', 'category_id' => 2]]);
        $box = $this->order('completed');
        $this->chooses = ['rows' => [1], 'kind' => 'box'];
        $this->ask('It broke')->assertJsonCount(2, 'person.choice.rows');
        $this->ask('My box broke')->assertJsonPath('person.order_id', $box->id);
        $this->order('completed');
        $this->ask('My box broke')->assertJsonCount(2, 'person.choice.rows');
        $this->chooses = ['rows' => [3], 'kind' => 'it'];
        $this->ask('It broke')->assertJsonCount(3, 'person.choice.rows');
    }

    public function test_a_typed_choice_is_checked_as_a_whole_and_keeps_the_original_complaint(): void
    {
        $one = $this->order('completed');
        $one->productCarts()->first()->update(['product_snapshot' => ['name' => 'صندوق مربع', 'english_name' => 'Square box']]);
        $two = $this->order('completed');
        $row = fn (Cart $order) => ['order_id' => $order->id, 'line_id' => $order->productCarts()->value('id')];
        $history = fn ($first) => [['role' => 'user', 'content' => 'My box arrived broken!'], ['role' => 'assistant', 'content' => 'Which product?', 'choice' => ['topic' => 'damaged', 'rows' => [$first, $row($one)]]]];
        $this->said = ['language' => 'en', 'response' => 'Hello', 'handover' => null];
        foreach (['التاني', 'the square one'] as $text) {
            $this->ask($text, $history($row($two)))->assertJsonPath('person.message', 'My box arrived broken!')->assertJsonPath('person.order_id', $one->id);
        }
        [, $other] = $this->createCustomer('other@example.com');
        $two->update(['customer_id' => $other->id]);
        $this->ask('التاني', $history($row($two)))->assertJsonPath('person', null);
        $this->ask('التاني', $history(['order_id' => $one->id, 'line_id' => $row($two)['line_id']]))->assertJsonPath('person', null);
        $this->ask('التاني', $history(['order_id' => 'bad']))->assertUnprocessable();
    }

    public function test_the_previous_choice_identifies_a_line_in_a_multi_product_order(): void
    {
        $one = $this->order('completed');
        $tray = $one->productCarts()->create(['count' => 1, 'product_snapshot' => ['name' => 'صينية']]);
        $last = ['role' => 'assistant', 'content' => 'Ready', 'orders' => [$one->id], 'line_id' => $tray->id];
        $this->ask('وهذا مكسور', [$last])->assertJsonPath('person.line_id', $tray->id);
        $this->ask('وهذا مكسور', [[...$last, 'line_id' => 99999]])->assertJsonCount(2, 'person.choice.rows');
    }

    public function test_a_named_order_outside_the_eligible_set_is_never_replaced_by_the_only_one_left(): void
    {
        $shipped = $this->order('shipped');
        $this->order('completed');
        $this->ask('وصلني مكسور '.ApiPresenter::orderNumber($shipped))->assertJsonPath('person.order_id', null);
    }

    public function test_a_typed_order_only_answers_a_choice_and_leaves_a_new_question_alone(): void
    {
        $one = $this->order('shipped');
        $two = $this->order('new');
        $choice = ['topic' => 'late', 'rows' => [['order_id' => $two->id], ['order_id' => $one->id]]];
        $history = [['role' => 'user', 'content' => 'Where is my late order?'], ['role' => 'assistant', 'content' => 'Which order?', 'choice' => $choice]];
        $this->said = ['language' => 'en', 'response' => 'A new answer', 'handover' => null];
        $this->ask('How do I return '.ApiPresenter::orderNumber($one).'?', $history)->assertJsonPath('person', null);
        $this->ask('the second one', $history)->assertJsonPath('person.message', 'Where is my late order?')
            ->assertJsonPath('person.order_id', $one->id)->assertJsonPath('person.product_id', null);
        $this->assertSame([], $this->looked);
    }

    /** Three rules about what a model may write in a customer's name had gaps (docs/academic/assistant-agents/faults-and-limits.md). */
    public function test_the_message_is_what_the_customer_wrote_whatever_the_model_writes(): void
    {
        foreach (['وصلتني العلبة مكسورة، وأرجو استبدالها.', 'أرجو إلغاء الطلب.', 'أرسلوا لي علبة أخرى.', 'Please, send me a new box.', 'وصل الطلب ORD-20261201-0210 مكسوراً.', '', null] as $written) {
            $this->said['handover']['details']['message'] = $written;
            $this->ask('وصلتني العلبة مكسورة، بس ما بدي ألغي الطلب')->assertOk()->assertJsonPath('person.message', 'وصلتني العلبة مكسورة، بس ما بدي ألغي الطلب');
        }
    }

    public function test_a_guest_keeps_the_message_and_hears_the_other_ways_too(): void
    {
        $this->postJson('/api/chat', ['message' => 'وصلتني العلبة مكسورة', 'session_id' => 's'])->assertOk()
            ->assertJsonPath('response', 'يؤسفني أن المنتج لم يصلك سليماً. كتبتُ لك رسالة جاهزة للفريق، وإرسالها يحتاج إلى تسجيل الدخول. يمكنك أيضاً الاتصال بنا على {phone}، أو مراسلتنا على واتساب {whatsapp}.')
            ->assertJsonPath('sign_in', true)
            ->assertJsonPath('person', ['subject' => 'منتج وصل متضرراً', 'message' => 'وصلتني العلبة مكسورة', 'order_id' => null, 'product_id' => null]);

        $this->assertSame([], $this->looked);
    }

    public function test_whoever_asks_for_a_person_gets_the_offer_also_when_the_model_missed_it(): void
    {
        config(['services.chatbot.per_minute' => 60]);
        $this->said = ['response' => 'يمكنك زيارة صفحة تواصل معنا.', 'language' => 'ar', 'handover' => null];

        foreach (['بدي احكي مع موظف', 'في موظف؟', 'موظف لو سمحت', 'Can I speak to your team?', 'ممكن احكي مع الفريق؟', 'في حدا يحكي معي؟', 'I want to talk to a real person', 'عندي شكوى', 'بدي موظف', 'وين المسؤول؟', 'في حدا من الفريق؟', 'real person please', 'I want a human', 'Is there someone I can talk to?', 'وين خدمة العملاء؟', 'خدمة الزبائن', 'Can I speak to an agent?', 'I need customer support', 'حولني على موظف'] as $words) {
            $this->ask($words)->assertJsonPath('response', "يمكنك زيارة صفحة تواصل معنا.\n\n".self::READY)
                ->assertJsonPath('person.message', $words);
        }
        foreach (['بدي هدية لموظف عندي', 'في هدية لموظف؟', 'شو بتقترحوا لفريق كرة؟', 'A gift for my team', 'كيف برجّع منتج؟', 'مين صنع هالصندوق؟', 'A gift for a person who has everything', 'A gift for someone who speaks Arabic', 'بدي هدية لمديري، شخص كتير بيحكي عن الشام', 'احكيلي عن هدية لحدا بيحب الشام', 'بدي هدية بتعجب حدا من الفريق', 'Tell me about a gift for a person who loves wood'] as $words) {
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

        $this->ask('وصلتني العلبة مكسورة')->assertOk()->assertJsonPath('person.message', 'وصلتني العلبة مكسورة')->assertJsonPath('person.order_id', null);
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
    private function ask(string $message, array $history = [], ?int $page = null): TestResponse
    {
        return $this->postJson('/api/customers/chat', ['message' => $message, 'session_id' => 'browser-session', 'conversation_history' => $history, 'page_product' => $page]);
    }

    private function order(string $status): Cart
    {
        $order = Cart::query()->create(['customer_id' => $this->customer->id, 'status' => $status, 'placed_at' => now()->addMinutes(Cart::query()->count())]);
        ProductCart::query()->create(['cart_id' => $order->id, 'count' => 1, 'product_snapshot' => ['name' => 'صندوق صدف', 'category_id' => 1]]);

        return $order;
    }
}

<?php

namespace Tests\Feature\Assistant;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Services\assistant\OrdersAgent;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * What a customer hears about their own orders from the assistant (#199). The model is played here: it only says which
 * orders are meant and what about them, and every word of the answer comes from the shop's records.
 */
class OrdersAgentTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE = 'http://chatbot.internal:18001';

    /** @var array<string, mixed>|null what the orders agent's model chooses */
    private ?array $chooses = ['rows' => [1], 'about' => 'stage'];

    private string $language = 'ar';

    private string $also = '';

    /** @var list<array<string, mixed>> the bodies that the orders agent was sent */
    private array $asked = [];

    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.chatbot.url' => self::SERVICE, 'services.chatbot.api_key' => 'key', 'services.chatbot.agents' => ['products', 'orders', 'person'], 'app.storefront_url' => 'https://shop.test']);
        Carbon::setTestNow('2026-12-28 12:00:00');
        [$user, $this->customer] = $this->createCustomer();
        $this->signInPortal($user);

        Http::preventStrayRequests();
        Http::fake(function (Request $request) {
            if ($request->url() === self::SERVICE.'/chat') {
                $this->assertContains('orders', $request['agents']);

                return Http::response(['response' => '', 'language' => $this->language, 'handover' => ['agent' => 'orders', 'also' => $this->also]]);
            }
            $this->assertSame(self::SERVICE.'/agents/orders', $request->url());
            $this->asked[] = $request->data();

            return $this->chooses === null ? Http::response(['detail' => ['code' => 'provider_timeout']], 504) : Http::response(['tool' => 'answer_orders', 'arguments' => $this->chooses]);
        });
    }

    public function test_the_order_that_is_meant_is_answered_from_the_shops_records(): void
    {
        $this->order('completed', '2026-12-01', ['completed_at' => '2026-12-04 10:00:00']);
        $order = $this->order('shipped', '2026-12-26', ['shipped_at' => '2026-12-27 09:00:00']);

        $this->ask('وين صار طلبي؟')->assertOk()
            ->assertJsonPath('response', 'طلبك في الطريق إليك، وقد خرج من المتجر يوم 27 كانون الأول 2026.')
            ->assertJsonPath('orders', [['id' => $order->id, 'order_number' => ApiPresenter::orderNumber($order), 'status' => 'shipped', 'placed_at' => '2026-12-26T08:00:00.000000Z']])
            ->assertJsonPath('sign_in', false)
            ->assertJsonPath('products', []);
    }

    /** @param  array<string, mixed>  $dates */
    #[DataProvider('stages')]
    public function test_each_stage_has_its_sentence(string $status, array $dates, string $sentence): void
    {
        $this->order($status, '2026-12-20', $dates);

        $this->ask('وين صار طلبي؟')->assertJsonPath('response', $sentence);
    }

    /** @return array<string, array{string, array<string, string>, string}> */
    public static function stages(): array
    {
        return [
            'new' => ['new', [], 'وصلنا طلبك يوم 20 كانون الأول 2026، وتجهيزه هو الخطوة التالية.'],
            'processing' => ['processing', ['processing_at' => '2026-12-21 09:00:00'], 'نجهّز لك الآن الطلب الذي وصلنا يوم 20 كانون الأول 2026.'],
            'arrived' => ['completed', ['completed_at' => '2026-12-24 09:00:00'], 'وصلك هذا الطلب يوم 24 كانون الأول 2026.'],
            // Before the dates of the stages were kept (#297).
            'arrived, no date' => ['completed', ['completed_at' => null], 'وصلك هذا الطلب.'],
            'cancelled' => ['cancelled', ['cancelled_at' => '2026-12-21 09:00:00'], 'أُلغي هذا الطلب يوم 21 كانون الأول 2026.'],
            'came back' => ['returned', ['returned_at' => '2026-12-26 09:00:00'], 'عاد إلينا هذا الطلب يوم 26 كانون الأول 2026.'],
            'refused' => ['refused', ['refused_at' => '2026-12-25 09:00:00'], 'لم يُستلم هذا الطلب، فقد رُفض عند التوصيل يوم 25 كانون الأول 2026.'],
        ];
    }

    /** @param  array<string, mixed>  $order */
    #[DataProvider('returns')]
    public function test_whether_an_order_can_still_be_returned_is_worked_out_by_code(string $status, array $order, string $sentence, string $country = 'SY'): void
    {
        $this->order($status, '2026-12-20', $order, $country);
        $this->chooses = ['rows' => [1], 'about' => 'return'];

        $this->ask('لسا فيني رجّعه؟')->assertJsonPath('response', $sentence);
    }

    /** @return array<string, array{0: string, 1: array<string, string>, 2: string, 3?: string}> */
    public static function returns(): array
    {
        return [
            'open' => ['completed', ['completed_at' => '2026-12-26 09:00:00'], 'يمكنك إرجاع منتجات هذا الطلب حتى يوم 29 كانون الأول 2026، بإحضارها إلى أي فرع غير مستخدمة وبحالتها الأصلية.'],
            'over' => ['completed', ['completed_at' => '2026-12-22 09:00:00'], 'انتهت مهلة إرجاع هذا الطلب يوم 25 كانون الأول 2026.'],
            'not there yet' => ['shipped', [], 'تبدأ مهلة إرجاع هذا الطلب يوم تستلمه، وهي 3 أيام.'],
            'abroad' => ['completed', ['completed_at' => '2026-12-26 09:00:00'], 'إرجاع طلب خارج سوريا يكون بالاتفاق مع الفريق من صفحة [تواصل معنا](https://shop.test/contact).', 'DE'],
            'cancelled' => ['cancelled', ['cancelled_at' => '2026-12-21 09:00:00'], 'أُلغي هذا الطلب يوم 21 كانون الأول 2026.'],
        ];
    }

    public function test_what_a_branch_took_back_already_is_no_longer_there_to_return(): void
    {
        $order = $this->order('completed', '2026-12-20', ['completed_at' => '2026-12-26 09:00:00']);
        $this->chooses = ['rows' => [1], 'about' => 'return'];
        $this->takeBackOneOf($order);
        $this->ask('لسا فيني رجّعه؟')->assertJsonPath('response', 'يمكنك إرجاع ما بقي معك من هذا الطلب حتى يوم 29 كانون الأول 2026، بإحضاره إلى أي فرع غير مستخدم وبحالته الأصلية.');
    }

    public function test_no_day_is_promised_and_no_amount_is_named(): void
    {
        $order = $this->order('shipped', '2026-12-26', ['shipped_at' => '2026-12-27 09:00:00']);

        $this->chooses = ['rows' => [1], 'about' => 'arrival'];
        $this->ask('إيمت بيوصل؟')->assertJsonPath('response', "طلبك في الطريق إليك، وقد خرج من المتجر يوم 27 كانون الأول 2026.\n\nلا يحدّد المتجر يوم الوصول، فهو يختلف حسب المدينة وشركة الشحن. يمكنك أن تسأل الفريق من صفحة [تواصل معنا](https://shop.test/contact).");

        $this->chooses = ['rows' => [1], 'about' => 'amount'];
        $this->ask('قديش دفعت؟')->assertJsonPath('response', "تجد ثمن هذا الطلب وفاتورته في [صفحة الطلب](https://shop.test/orders/{$order->id}).");
    }

    public function test_an_order_that_has_arrived_needs_no_word_about_the_day(): void
    {
        $this->order('completed', '2026-12-20', ['completed_at' => '2026-12-24 09:00:00']);
        $this->chooses = ['rows' => [1], 'about' => 'arrival'];

        $this->ask('إيمت بيوصل؟')->assertJsonPath('response', 'وصلك هذا الطلب يوم 24 كانون الأول 2026.');
    }

    public function test_what_is_in_an_order_is_what_was_bought_then_in_the_language_of_the_conversation(): void
    {
        $this->order('new', '2026-12-26');
        $this->chooses = ['rows' => [1], 'about' => 'products'];

        $this->ask('شو فيه؟')->assertJsonPath('response', 'في هذا الطلب: صندوق صدف (2)، مرآة يد.');
        $this->language = 'en';
        $this->ask('What is in it?')->assertJsonPath('response', 'In this order: Pearl box (2), مرآة يد.');
    }

    public function test_several_orders_stand_as_rows_under_one_sentence(): void
    {
        $orders = array_map(fn (int $day): int => $this->order('completed', "2026-12-0$day")->id, [1, 2, 3, 4]);
        $this->chooses = ['rows' => [1, 2, 3, 4, 1], 'about' => 'stage'];

        $answer = $this->ask('فرجيني طلباتي')->assertJsonPath('response', 'هذه طلباتك كما هي الآن في المتجر.');

        $this->assertSame([$orders[3], $orders[2], $orders[1]], $answer->json('orders.*.id'));
    }

    public function test_the_model_gets_no_amount_no_address_and_nothing_of_the_customer(): void
    {
        foreach (range(1, 6) as $day) {
            $this->order('completed', "2026-12-0$day");
        }

        $this->ask('وين صار طلبي؟');

        $this->assertSame(['message', 'session_id', 'conversation_history', 'language', 'must_finish', 'today', 'orders'], array_keys($this->asked[0]));
        $this->assertSame('2026-12-28', $this->asked[0]['today']);
        $this->assertCount(5, $this->asked[0]['orders']);
        $this->assertSame([
            'row' => 1, 'number' => 'ORD-20261206-0006', 'placed_on' => '2026-12-06', 'stage' => 'completed',
            'products' => [['name' => 'صندوق صدف', 'count' => 2], ['name' => 'مرآة يد', 'count' => 1]],
        ], $this->asked[0]['orders'][0]);
    }

    public function test_order_positions_follow_display_order_and_skip_unknown_ids(): void
    {
        $older = $this->order('completed', '2026-12-01');
        $newer = $this->order('shipped', '2026-12-26');

        $this->ask('التاني وين صار؟', [
            ['role' => 'assistant', 'content' => 'طلبان', 'orders' => [$older->id, 999, $newer->id]],
        ])->assertOk();

        $this->assertSame([2, 1], $this->asked[0]['conversation_history'][0]['orders_shown']);
    }

    public function test_nobody_hears_of_the_order_of_another_customer(): void
    {
        $mine = $this->order('shipped', '2026-12-26');
        [, $other] = $this->createCustomer('other@example.com');
        $theirs = $this->order('new', '2026-12-27', customer: $other);
        $this->chooses = ['rows' => [2, $theirs->id, 1], 'about' => 'stage'];

        // A browser can send any number as an order that was shown.
        $answer = $this->ask('وهاد وين صار؟', [['role' => 'assistant', 'content' => 'وصلنا طلبك.', 'orders' => [$theirs->id, $mine->id]]]);

        $this->assertSame([$mine->id], $answer->json('orders.*.id'));
        $this->assertCount(1, $this->asked[0]['orders']);
        $this->assertSame([['role' => 'assistant', 'content' => 'وصلنا طلبك.', 'orders_shown' => [1]]], $this->asked[0]['conversation_history']);
    }

    public function test_an_order_that_is_not_there_is_not_replaced_by_another_one(): void
    {
        $this->order('shipped', '2026-12-26');
        $this->chooses = ['rows' => [], 'about' => 'stage'];

        $this->ask('وين السجادة اللي طلبتها؟')->assertJsonPath('orders', [])
            ->assertJsonPath('response', 'لم أجد هذا الطلب بين آخر طلباتك. تجدها كلها، ومعها الطلبات المخصصة، في [طلباتي](https://shop.test/orders).');
    }

    public function test_without_any_order_no_model_is_asked(): void
    {
        Cart::query()->create(['customer_id' => $this->customer->id, 'status' => 'in-progres']);

        $this->ask('وين صار طلبي؟')->assertJsonPath('orders', [])
            ->assertJsonPath('response', 'لا أجد في حسابك طلباً من المتجر حتى الآن. الطلبات المخصصة تجدها في [طلباتي](https://shop.test/orders).');

        $this->assertSame([], $this->asked);
    }

    public function test_when_the_model_fails_the_latest_orders_are_shown_all_the_same(): void
    {
        $order = $this->order('shipped', '2026-12-26');

        foreach ([null, [], ['rows' => 'x', 'about' => ['stage']], ['rows' => [7, '1', null], 'about' => 'stage']] as $this->chooses) {
            $this->ask('وين صار طلبي؟')->assertOk()
                ->assertJsonPath('response', 'هذه طلباتك كما هي الآن في المتجر.')
                ->assertJsonPath('orders.*.id', [$order->id]);
        }
    }

    public function test_an_answer_that_failed_is_about_orders_all_the_same(): void
    {
        $this->app->bind(OrdersAgent::class, fn (): never => throw new RuntimeException('the records cannot be read'));

        $this->ask('وين صار طلبي رقم 31؟')->assertOk()->assertJsonPath('orders', [])
            ->assertJsonPath('response', trans('assistant.failed.orders', ['orders' => 'https://shop.test/orders'], 'ar'));
    }

    public function test_a_guest_is_asked_to_sign_in_by_code_alone(): void
    {
        $this->also = 'المهلة 3 أيام من يوم الاستلام.';
        $this->order('shipped', '2026-12-26');

        // Even in a browser that is signed in: this address knows nobody.
        $this->postJson('/api/chat', ['message' => 'وين صار طلبي؟', 'session_id' => 's'])->assertOk()
            ->assertJsonPath('response', 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.')
            ->assertJsonPath('sign_in', true)
            ->assertJsonPath('orders', [])
            ->assertJsonPath('also', $this->also);

        $this->assertSame([], $this->asked);
    }

    public function test_the_address_for_customers_needs_a_customer(): void
    {
        $this->postJson('/api/customers/logout')->assertNoContent();
        $this->bootstrapCustomerCsrf();

        $this->ask('وين صار طلبي؟')->assertUnauthorized();
        Http::assertNothingSent();
    }

    /** @param  list<array<string, mixed>>  $history */
    private function ask(string $message, array $history = []): TestResponse
    {
        return $this->postJson('/api/customers/chat', ['message' => $message, 'session_id' => 'browser-session', 'conversation_history' => $history]);
    }

    private function takeBackOneOf(Cart $order): void
    {
        $now = ['created_at' => now(), 'updated_at' => now()];
        $unit = ['product_cart_id' => $order->productCarts()->value('id'), 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'refundable_amount' => 92.75, ...$now];
        $store = Store::query()->create(['name' => 'Al-Hamidiyah', 'name_ar' => 'الحميدية', 'city' => 'Damascus', 'address' => 'Al-Hamidiyah', 'status' => 'active'])->id;
        $visit = DB::table('customer_return_visits')->insertGetId(['cart_id' => $order->id, 'store_id' => $store, 'status' => 'confirmed', ...$now]);
        $item = DB::table('customer_return_visit_items')->insertGetId([...$unit, 'customer_return_visit_id' => $visit, 'product_snapshot' => '{}', 'gross_unit_amount' => 92.75, 'reason' => 'customer_preference']);
        DB::table('customer_return_unit_acceptances')->insert([...$unit, 'customer_return_visit_item_id' => $item, 'store_id' => $store, 'accepted_at' => now()]);
    }

    /** @param  array<string, mixed>  $more */
    private function order(string $status, string $day, array $more = [], string $country = 'SY', ?Customer $customer = null): Cart
    {
        $order = Cart::query()->create([
            'customer_id' => ($customer ?? $this->customer)->id, 'status' => $status, 'placed_at' => "$day 08:00:00",
            'total_price_before_coupon' => 1185.5, 'total_price_after_coupon' => 1185.5, 'note' => 'اتصلوا قبل الوصول', ...$more,
        ]);
        // The stage's own date is filled in by the model; an old order has none.
        Cart::query()->whereKey($order->id)->update($more);
        foreach ([['صندوق صدف', 'Pearl box', 2], ['مرآة يد', null, 1]] as [$name, $english, $count]) {
            ProductCart::query()->create(['cart_id' => $order->id, 'count' => $count, 'product_snapshot' => ['name' => $name, 'english_name' => $english, 'price' => 92.75]]);
        }
        Shipping::query()->create(['cart_id' => $order->id, 'country' => $country, 'city' => 'Damascus', 'recipient_phone' => '0999123456']);

        return $order->fresh();
    }
}

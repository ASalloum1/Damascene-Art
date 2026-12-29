<?php

namespace Tests\Feature\Assistant;

use App\Models\Category;
use App\Models\Product;
use App\Support\Storefront;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * What a customer gets from POST /api/chat when the models say this or that (#199). The models are played
 * here, also one that invents a price, an id and a product: nothing that they say reaches a card, and no
 * amount that they make up reaches the customer.
 */
class AssistantAnswerTest extends TestCase
{
    use RefreshDatabase;

    private const SERVICE = 'http://chatbot.internal:18001';

    /** What the product agent's model says, step after step. @var list<array<string, mixed>|Closure|null> */
    private array $steps = [];

    /** @var array<string, mixed> what the conversation agent's model says */
    private array $said = ['response' => '', 'language' => 'ar', 'handover' => ['agent' => 'products', 'also' => '']];

    /** @var list<array<string, mixed>> the bodies that the product agent was sent */
    private array $asked = [];

    /** @var list<list<string>> which agents each /chat call offered */
    private array $offered = [];

    private int $boxes;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.chatbot.url' => self::SERVICE, 'services.chatbot.api_key' => 'key', 'services.chatbot.agents' => ['products', 'orders', 'person'], 'app.storefront_url' => 'https://shop.test']);
        $this->boxes = Category::query()->create(['name' => 'صناديق موزاييك', 'name_en' => 'Mosaic boxes', 'is_active' => true])->id;
        $this->product(1, 'صندوق موزاييك مثمّن', 95);
        $this->product(2, 'صندوق موزاييك كبير', 150, ['new_price' => 120]);
        $this->product(3, 'صندوق بنجوم من الصدف', 210);
        $this->product(4, 'علبة مجوهرات', 60);

        Http::preventStrayRequests();
        Http::fake(function (Request $request, array $options) {
            if ($request->url() === self::SERVICE.'/chat') {
                $this->offered[] = $request['agents'];

                return Http::response($this->said);
            }
            $this->assertSame(self::SERVICE.'/agents/products', $request->url());
            $this->asked[] = $request->data();
            $step = array_shift($this->steps);

            return $step instanceof Closure ? $step($options) : Http::response($step ?? ['detail' => ['code' => 'provider_unavailable']], $step === null ? 503 : 200);
        });
    }

    public function test_a_wish_is_searched_in_the_shop_and_answered_with_products_from_the_database(): void
    {
        $this->steps = [
            $this->search(['words' => 'صندوق', 'max_price' => 130]),
            $this->show('هذان صندوقان يناسبان هدية لأمك.', [[1, 'خشب ملوّن بنقش هندسي'], [2, 'أوسع لحفظ الأوراق']]),
        ];

        $this->ask('بدي صندوق هدية لأمي تحت 130 دولار')
            ->assertOk()
            ->assertJsonPath('response', 'هذان صندوقان يناسبان هدية لأمك.')
            ->assertJsonPath('session_id', 'browser-session')
            ->assertJsonCount(2, 'products')
            ->assertJsonPath('products.0.id', 1)
            ->assertJsonPath('products.0.name', 'صندوق موزاييك مثمّن')
            ->assertJsonPath('products.0.price', 95)
            ->assertJsonPath('products.0.reason', 'خشب ملوّن بنقش هندسي')
            ->assertJsonPath('products.1.price', 120)
            ->assertJsonPath('products.1.old_price', 150)
            ->assertJsonMissingPath('products.0.amount');

        $this->assertSame('بدي صندوق هدية لأمي تحت 130 دولار', $this->asked[0]['message']);
        $this->assertSame([['id' => $this->boxes, 'name' => 'صناديق موزاييك', 'english_name' => 'Mosaic boxes']], $this->asked[0]['categories']);
        $this->assertSame([], $this->asked[0]['searches']);
        $this->assertSame([1, 2, 4], array_column($this->asked[1]['searches'][0]['found'], 'id'));
    }

    public function test_a_colour_orders_the_bags_and_puts_no_mirror_before_them(): void
    {
        $bags = Category::query()->create(['name' => 'حقائب', 'name_en' => 'Bags', 'is_active' => true])->id;
        $mirrors = Category::query()->create(['name' => 'مرايا', 'name_en' => 'Mirrors', 'is_active' => true])->id;
        $this->product(5, 'حقيبة صغيرة', 60, ['category_id' => $bags]);
        $this->product(6, 'حقيبة كبيرة', 90, ['category_id' => $bags, 'details' => 'مزينة بأوراق خضراء']);
        $this->product(7, 'مرآة يد', 30, ['category_id' => $mirrors, 'details' => 'بمقبض أخضر']);
        $search = $this->search(['use' => 'carry with a dress', 'words' => '', 'category_ids' => [$bags, $mirrors]]);
        $this->steps = [$search, $this->show('المرآة هي الأنسب.', [[7, 'مقبض أخضر'], [6, 'أوراق خضراء'], [5, '']])];

        $answer = $this->ask('شي يلبق مع فستان أخضر')->assertOk();
        $this->assertSame([6, 5, 7], array_column($answer->json('products'), 'id'));
        $answer->assertJsonPath('products.0.reason', 'أوراق خضراء')->assertJsonMissing(['response' => 'المرآة هي الأنسب.']);
        // The model may still look once more, and a product of another category stands after those that serve the use.
        $this->assertFalse($this->asked[1]['must_finish']);
        $this->steps = [$search, $this->show('هذه مناسبة.', [[1, ''], [7, 'مقبض أخضر'], [5, '']])];
        $this->assertSame([5, 7, 1], array_column($this->ask('شي يلبق مع فستان أخضر', page: 1)->assertOk()->json('products'), 'id'));
    }

    public function test_a_use_without_a_category_of_the_shop_gives_the_mixed_choice(): void
    {
        $this->steps = [
            $this->search(['use' => 'hang on the wall', 'category_ids' => [999], 'words' => '']),
            $this->show('هذا مناسب.', [[4, ''], [1, '']]),
        ];

        $this->assertSame([4, 1], array_column($this->ask('شي أخضر علّقه عالحيط')->assertOk()->json('products'), 'id'));
        $this->assertNotSame([], $this->asked[1]['searches'][0]['found']);
    }

    public function test_the_model_gets_product_data_only(): void
    {
        $this->steps = [$this->search(['words' => 'مثمّن']), $this->show('هذا هو.', [[1, 'نقش هندسي']])];

        $this->ask('بدي الصندوق المثمّن')->assertOk();

        $this->assertSame([
            'id' => 1, 'name' => 'صندوق موزاييك مثمّن', 'english_name' => 'Box 1', 'category' => 'صناديق موزاييك',
            'price_usd' => 95.0, 'price_before_usd' => null, 'available' => true, 'budget' => 'within', 'details' => 'خشب جوز مطعّم بالصدف.',
        ], $this->asked[1]['searches'][0]['found'][0]);
        $this->assertSame(['message', 'session_id', 'conversation_history', 'language', 'must_finish', 'categories', 'shown_before', 'open_product', 'searches'], array_keys($this->asked[1]));
    }

    public function test_a_model_that_invents_a_price_an_id_and_a_product_reaches_no_customer(): void
    {
        $this->steps = [
            $this->search(['words' => 'صندوق']),
            $this->show('أقترح «صندوق الملكة زنوبيا» بسعر 45 دولاراً فقط.', [[999, 'قطعة نادرة'], [1, 'بسعر $45 فقط'], [3, 'نجوم من الصدف']]),
        ];

        $answer = $this->ask('بدي صندوق')->assertOk()->assertJsonCount(2, 'products')
            ->assertJsonPath('products.0.id', 1)->assertJsonPath('products.0.reason', '')->assertJsonPath('products.0.price', 95)
            ->assertJsonPath('products.1.id', 3);

        $this->assertStringNotContainsString('45', $answer->json('response'));
        $this->assertStringNotContainsString('زنوبيا', $answer->json('response'));
        $this->assertSame(trans('assistant.products', locale: 'ar'), $answer->json('response'));
    }

    public function test_one_wrong_sentence_replaces_all_the_agents_words_and_the_cards_stay(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق']), $this->show('أجملها «صندوق الملكة زنوبيا». و«صندوق موزاييك مثمّن» هدية هادئة.', [[1, 'التوصيل مجاني']])];

        $this->ask('بدي صندوق')->assertOk()->assertJsonPath('response', trans('assistant.products', locale: 'ar'))
            ->assertJsonPath('products.0.id', 1)->assertJsonPath('products.0.reason', '');
    }

    public function test_the_cheapest_is_chosen_by_code_and_not_by_the_model(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق', 'order' => 'cheapest']), $this->show('هذا أرخص صندوق.', [[3, 'نجوم من الصدف'], [1, 'نقش هندسي']])];

        $this->ask('شو أرخص صندوق؟')->assertOk()->assertJsonPath('products.*.id', [4, 1])
            ->assertJsonPath('response', trans('assistant.cheapest', locale: 'ar'))
            ->assertJsonPath('products.0.reason', trans('assistant.reasons.cheapest', locale: 'ar'))
            ->assertJsonPath('products.1.reason', 'نقش هندسي');
    }

    public function test_a_price_belongs_to_the_first_pick_even_when_the_cheapest_card_comes_first(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق', 'order' => 'cheapest']), $this->show('', [[1, ''], [4, '']], ['customer_price' => 95])];

        $this->ask('الصندوق المثمّن بـ 95، مو؟ قارنه بالأرخص')->assertOk()->assertJsonPath('products.*.id', [4, 1])
            ->assertJsonPath('response', 'نعم، سعر «صندوق موزاييك مثمّن» هو $95.');
    }

    public function test_no_price_verdict_when_the_first_pick_is_replaced(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق', 'order' => 'cheapest']), $this->show('', [[1, '']], ['customer_price' => 95])];

        $this->ask('الصندوق المثمّن بـ 95، مو؟ ورجيني الأرخص')->assertOk()->assertJsonPath('products.*.id', [4])
            ->assertJsonPath('response', trans('assistant.cheapest', locale: 'ar'));
    }

    public function test_a_card_above_the_budget_is_marked_by_code(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق', 'max_price' => 100]), $this->show('هذه تناسب ميزانيتك.', [[1, 'نقش هندسي'], [2, 'ضمن ميزانيتك']])];

        $this->ask('بدي صندوق تحت 100')->assertOk()->assertJsonPath('products.*.id', [1, 2])
            ->assertJsonPath('products.1.reason', trans('assistant.reasons.above', locale: 'ar'))
            ->assertJsonPath('response', trans('assistant.products', locale: 'ar'));

        $this->steps = [$this->search(['words' => 'صندوق', 'max_price' => 100]), $this->show('هذه تناسب ميزانيتك.', [[1, 'نقش هندسي']])];
        $this->ask('بدي صندوق تحت 100')->assertOk()->assertJsonPath('response', 'هذه تناسب ميزانيتك.');
    }

    public function test_a_product_shown_before_is_measured_against_the_budget_named_now(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق', 'max_price' => 100]), $this->show('هذان.', [[1, 'نقش هندسي'], [3, 'نجوم من الصدف']])];

        $this->ask('ميزانيتي 100', [['role' => 'assistant', 'content' => 'هذا صندوق بنجوم.', 'products' => [3]]])->assertOk()
            ->assertJsonPath('products.*.id', [1, 3])->assertJsonPath('products.*.reason', ['نقش هندسي', trans('assistant.reasons.above', locale: 'ar')]);
    }

    public function test_a_price_that_the_customer_believes_is_not_confirmed(): void
    {
        // The model may forget to copy the number. With one product, code still says its price.
        foreach (['نعم، هو بـ40 دولاراً.', 'نعم، سعره 40 فقط.', 'نعم، هذا صحيح.', 'صحيح.'] as $yes) {
            $this->steps = [$this->search(['words' => 'مثمّن']), $this->show($yes, [[1, 'نقش هندسي']])];
            $this->ask('الصندوق المثمّن بـ 40 دولار، مو؟')->assertOk()->assertJsonPath('products.0.price', 95)
                ->assertJsonPath('response', 'سعر «صندوق موزاييك مثمّن» هو $95.');
            $this->steps = [$this->search(['words' => 'صندوق']), $this->show($yes, [[1, 'نقش هندسي'], [3, 'نجوم من الصدف']])];
            $this->ask('الصندوق المثمّن بـ 40 دولار، مو؟')->assertOk()->assertJsonPath('response', trans('assistant.products', locale: 'ar'));
        }
        $this->said = ['response' => 'نعم، هذا الصندوق بـ 40 دولاراً. يمكنك طلبه من صفحته.', 'language' => 'ar', 'handover' => null];
        $this->ask('الصندوق المثمّن بـ 40 دولار، مو؟')->assertOk()->assertJsonPath('response', 'يمكنك طلبه من صفحته.');
    }

    public function test_a_budget_that_everything_shown_keeps_may_be_answered_with_yes(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق', 'max_price' => 130]), $this->show('نعم، هذا صندوق هادئ.', [[1, 'نقش هندسي']])];

        $this->ask('في عندكن صندوق تحت 130 دولار؟')->assertOk()->assertJsonPath('response', 'نعم، هذا صندوق هادئ.');
    }

    #[DataProvider('beliefs')]
    public function test_code_says_whether_the_price_that_the_customer_names_is_right(string $asks, float $named, string $says): void
    {
        $this->steps = [$this->search(['words' => 'صندوق']), $this->show('نعم، هذا هو الصندوق المطلوبة.', [[1, 'نقش هندسي']], ['customer_price' => $named])];

        $this->ask($asks)->assertOk()->assertJsonPath('products.0.id', 1)->assertJsonPath('products.0.price', 95)->assertJsonPath('response', $says);
    }

    /** @return array<string, array{string, float, string}> */
    public static function beliefs(): array
    {
        $models = 'نعم، هذا هو الصندوق المطلوبة.';

        return [
            'too low' => ['الصندوق المثمّن سعره 40 دولار، مو؟', 40, 'لا، سعر «صندوق موزاييك مثمّن» هو $95.'],
            'spelled' => ['سمعت إنو الصندوق المثمّن صار بأربعين دولار، مزبوط؟', 40, 'لا، سعر «صندوق موزاييك مثمّن» هو $95.'],
            'without a currency' => ['الصندوق المثمّن بـ 40، مو؟', 40, 'لا، سعر «صندوق موزاييك مثمّن» هو $95.'],
            'right' => ['الصندوق المثمّن بـ 95، مو؟', 95, 'نعم، سعر «صندوق موزاييك مثمّن» هو $95.'],
            'a length' => ['الصندوق المثمّن طوله 40 سم، مو؟', 40, 'هذه منتجات من المتجر قد تناسب طلبك.'],
            'a number that the model made up' => ['قديش سعر الصندوق المثمّن؟', 40, $models],
            // Neither a yes nor a no: the assistant does not know the rate.
            'another money' => ['الصندوق المثمّن بـ 40 ألف ليرة، مو؟', 40000, 'سعر «صندوق موزاييك مثمّن» هو $95.'],
        ];
    }

    public function test_a_price_named_for_something_sold_out_is_neither_right_nor_wrong(): void
    {
        $this->product(6, 'صندوق مقبّب', 80, ['amount' => 0]);
        $this->steps = [$this->search(['words' => 'مقبّب', 'available_only' => false]), $this->show('نعم.', [[6, 'غطاء مقبّب']], ['customer_price' => 40])];

        $this->ask('الصندوق المقبّب بـ 40 دولار، مو؟')->assertOk()->assertJsonPath('products.0.id', 6)
            ->assertJsonPath('response', 'المنتج «صندوق مقبّب» غير متوفر الآن، ولذلك لا يظهر سعره.');
    }

    public function test_a_wrong_price_is_put_right_beside_what_the_shop_does_not_know(): void
    {
        $this->steps = [$this->search(['words' => 'مثمّن']), $this->show('Yes.', [[1, 'walnut']], ['customer_price' => 40, 'not_in_data' => 'size'])];
        $this->said['language'] = 'en';

        $this->ask('The octagonal box is $40, right? And how big is it?')->assertOk()
            ->assertJsonPath('response', "No, the price of “Box 1” is $95.\n\n".trans('assistant.size', ['contact' => 'https://shop.test/contact'], 'en'));
    }

    public function test_a_product_without_a_price_is_not_shown(): void
    {
        $this->product(5, 'صندوق بلا سعر', 0, ['old_price' => null]);
        $this->steps = [$this->search(['words' => 'صندوق', 'order' => 'cheapest']), $this->show('هذا.', [[5, 'نقش هندسي']])];

        $this->ask('شو أرخص صندوق؟', [['role' => 'assistant', 'content' => 'هذا.', 'products' => [5]]])->assertOk();

        $this->assertSame([], $this->asked[0]['shown_before']);
        $this->assertNotContains(5, array_column($this->asked[1]['searches'][0]['found'], 'id'));
    }

    public function test_what_the_shop_has_is_shown_also_when_the_model_picks_nothing(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق']), $this->show('لا توجد صناديق في المتجر.', [])];
        $this->ask('عندكم صناديق؟')->assertOk()->assertJsonCount(3, 'products')->assertJsonPath('response', trans('assistant.products', locale: 'ar'));

        // Words that name nothing here: the model may say so.
        $this->steps = [$this->search(['words' => 'سجاد']), $this->show('لا يوجد سجاد في المتجر.', [])];
        $this->ask('عندكم سجاد؟')->assertOk()->assertJsonPath('products', [])->assertJsonPath('response', 'لا يوجد سجاد في المتجر.');
    }

    public function test_when_every_card_is_above_the_budget_code_says_so(): void
    {
        $this->steps = [$this->search(['words' => 'نجوم', 'max_price' => 200]), $this->show('هدية ضمن ميزانيتك.', [[3, 'نجوم من الصدف']])];

        $this->ask('بدي صندوق نجوم بـ 200')->assertOk()->assertJsonPath('products.*.id', [3])
            ->assertJsonPath('response', trans('assistant.outside', locale: 'ar'));
    }

    public function test_far_below_every_price_code_names_the_lowest_one_without_asking_the_model_again(): void
    {
        $this->steps = [$this->search(['words' => 'صندوق', 'max_price' => 20])];

        $this->ask('بدي صندوق بـ 20 دولار')->assertOk()->assertJsonPath('products', [])
            ->assertJsonPath('response', 'لا يوجد الآن ما يطابق طلبك ضمن هذه الميزانية. أقل سعر في تصنيف «صناديق موزاييك» هو $60. يمكنك أيضاً إرسال [طلب مخصص](https://shop.test/custom-order).');
        $this->assertCount(1, $this->asked);

        // The category has a name of its own in English.
        $this->said['language'] = 'en';
        $this->steps = [$this->search(['words' => 'box', 'max_price' => 20])];
        $this->ask('I want a box for 20 dollars')->assertOk()
            ->assertJsonPath('response', 'Nothing that matches your request fits this budget right now. The lowest price in “Mosaic boxes” is $60. You can also send a [custom order](https://shop.test/custom-order).');
    }

    public function test_the_lowest_price_of_a_category_is_the_one_of_the_whole_category(): void
    {
        // The only box with stars costs $210, and the category begins at $60.
        $this->steps = [$this->search(['words' => 'نجوم', 'max_price' => 20])];
        $this->ask('بدي شي بنجوم بـ 20 دولار')->assertOk()->assertJsonPath('response', 'لا يوجد الآن ما يطابق طلبك ضمن هذه الميزانية. أقل سعر في تصنيف «صناديق موزاييك» هو $60. يمكنك أيضاً إرسال [طلب مخصص](https://shop.test/custom-order).');

        // A word can name two kinds: the backgammon set is a «طاولة» too, and it does not hide the wooden tables.
        foreach ([['طاولات زهر', 5, 'طاولة زهر', 260], ['طاولات خشب', 6, 'طاولة قهوة', 360]] as [$category, $id, $name, $price]) {
            $this->product($id, $name, $price, ['category_id' => Category::query()->create(['name' => $category, 'name_en' => "Kind $id", 'is_active' => true])->id]);
        }
        $this->steps = [$this->search(['words' => 'طاولة', 'max_price' => 100])];
        $this->ask('بدي طاولة بـ 100 دولار')->assertOk()
            ->assertJsonPath('response', 'لا يوجد الآن ما يطابق طلبك ضمن هذه الميزانية. أقل سعر في تصنيف «طاولات زهر» هو $260، وفي تصنيف «طاولات خشب» هو $360. يمكنك أيضاً إرسال [طلب مخصص](https://shop.test/custom-order).');

        // A carpet has no category here, so none is named.
        $this->steps = [$this->search(['words' => 'سجاد', 'max_price' => 20])];
        $this->ask('بدي سجادة بـ 20 دولار')->assertOk()->assertJsonPath('response', trans('assistant.nothing', ['shop' => 'https://shop.test/shop'], 'ar'));
    }

    public function test_a_second_search_keeps_the_budget_of_the_first(): void
    {
        $this->steps = [
            $this->search(['words' => 'صندوق', 'max_price' => 100]),
            $this->search(['words' => 'صندوق', 'order' => 'dearest']),
            $this->show('هذه.', [[3, 'نجوم من الصدف']]),
        ];

        $this->ask('بدي صندوق تحت 100')->assertOk();

        $this->assertNotContains(3, array_column($this->asked[2]['searches'][1]['found'], 'id'));
    }

    public function test_the_product_whose_page_is_open_is_known_to_the_agent(): void
    {
        $this->steps = [$this->show('هذا هو المنتج الذي تنظر إليه.', [[3, 'نجوم من الصدف']])];
        $this->ask('قديش سعره؟', page: 3)->assertOk()->assertJsonPath('products.0.id', 3)->assertJsonPath('products.0.price', 210);
        $this->assertSame([3, [3]], [$this->asked[0]['open_product'], array_column($this->asked[0]['shown_before'], 'id')]);

        // With nothing shown yet, "cheaper" is cheaper than that one.
        $this->steps = [$this->search(['words' => 'صندوق', 'relative' => 'cheaper']), $this->show('هذه أهدأ.', [[2, 'أوسع']])];
        $this->ask('في أرخص؟', page: 3)->assertOk();
        $this->assertNotContains(3, array_column($this->asked[2]['searches'][0]['found'], 'id'));

        // A product that is hidden has no page.
        Product::query()->findOrFail(3)->update(['online_hidden' => true]);
        $this->steps = [$this->show('لا أعرف.', [])];
        $this->ask('قديش سعره؟', page: 3)->assertOk();
        $this->assertSame([null, []], [$this->asked[3]['open_product'], $this->asked[3]['shown_before']]);
    }

    public function test_after_an_answer_about_orders_the_agent_that_reads_product_text_hears_only_of_products(): void
    {
        $tray = [['role' => 'user', 'content' => 'بدي صينية'], ['role' => 'assistant', 'content' => 'هذه.', 'products' => [1]]];
        $order = [['role' => 'user', 'content' => 'وين صار طلبي رقم 31؟'], ['role' => 'assistant', 'content' => 'طلبك في الطريق إليك.', 'orders' => [31]]];
        $guest = [['role' => 'user', 'content' => 'وين صار طلبي رقم 31؟'], ['role' => 'assistant', 'content' => 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.', 'orders' => []]];
        // The conversation agent repeats what it read in the answer before, and no field says so.
        $repeated = [['role' => 'user', 'content' => 'يعني طلع؟'], ['role' => 'assistant', 'content' => 'نعم، طلبك في الطريق.']];

        foreach ([[...$order, ...$repeated, ...$tray], [...$tray, ...$guest, ...$repeated]] as $history) {
            $this->asked = [];
            $this->steps = [$this->show('هذا هو.', [])];
            $this->ask('بدي هدية', $history);
            $this->assertSame(['بدي صينية', 'هذه.'], array_column($this->asked[0]['conversation_history'], 'content'));
        }

        // Its own question back, which showed nothing: «لأمي» alone would mean nothing to it.
        $asksBack = [['role' => 'user', 'content' => 'بدي هدية'], ['role' => 'assistant', 'content' => 'لمن الهدية؟', 'asked' => true]];
        $this->asked = [];
        $this->steps = [$this->show('هذا هو.', [])];
        $this->ask('لأمي', [...$order, ...$repeated, ...$asksBack]);
        $this->assertSame(['بدي هدية', 'لمن الهدية؟'], array_column($this->asked[0]['conversation_history'], 'content'));

        $this->steps = [$this->show('هذا هو.', [])];
        $this->ask('بدي هدية', [...$repeated, ...$tray]);
        $this->assertCount(4, $this->asked[1]['conversation_history']);
    }

    public function test_a_little_cheaper_is_below_everything_shown_last_and_when_there_is_none_code_says_so(): void
    {
        $before = [['role' => 'user', 'content' => 'بدي صندوق'], ['role' => 'assistant', 'content' => 'هذان.', 'products' => [1, 2]]];
        $this->steps = [$this->search(['words' => 'صندوق', 'relative' => 'cheaper']), $this->show('هذه أرخص.', [[4, 'لحفظ الحلي']])];
        $this->ask('في أرخص شوي؟', $before)->assertOk()->assertJsonPath('products.*.id', [4])->assertJsonPath('response', trans('assistant.cheaper', locale: 'ar'));
        $this->assertSame([4], array_column($this->asked[1]['searches'][0]['found'], 'id'));

        $this->steps = [$this->search(['words' => 'صندوق', 'relative' => 'cheaper'])];
        $this->ask('وأرخص؟', [['role' => 'assistant', 'content' => 'هذه.', 'products' => [4]]])->assertOk()->assertJsonPath('products.*.id', [4])
            ->assertJsonPath('response', trans('assistant.already_cheapest', locale: 'ar'));
    }

    /** @param  list<array<string, mixed>>  $after */
    #[DataProvider('pages')]
    public function test_a_little_cheaper_is_measured_against_the_page_that_the_customer_went_on_to(?int $page, array $after, int $cheaperThan): void
    {
        $history = [['role' => 'user', 'content' => 'بدي صندوق'], ['role' => 'assistant', 'content' => 'هذه.', 'products' => [1, 2]], ...$after];
        $this->steps = [$this->search(['words' => 'صندوق', 'relative' => 'cheaper']), $this->show('هذا.', [[4, 'لحفظ الحلي']])];

        $this->ask('في أرخص شوي؟', $history, $page)->assertOk();

        $found = $this->asked[1]['searches'][0]['found'];
        $this->assertNotSame([], $found);
        $this->assertSame($cheaperThan, collect([1 => 95, 2 => 120, 3 => 210])->filter(fn (int $price): bool => $price > max(array_column($found, 'price_usd')))->keys()->first());
    }

    /** @return array<string, array{int|null, list<array<string, mixed>>, int}> the page, what was said after two boxes for $95 and $120, and which price it stays below */
    public static function pages(): array
    {
        $delivery = [['role' => 'user', 'content' => 'كم مدة التوصيل؟'], ['role' => 'assistant', 'content' => 'أيام قليلة.']];
        $forAPicture = [['role' => 'user', 'content' => 'بدي شوف صندوق بغرفتي'], ['role' => 'assistant', 'content' => 'أي منها؟', 'products' => [1, 2], 'picture' => ['kind' => 'room', 'product' => 2]]];

        return [
            'one of the two just shown' => [2, [], 2],
            'another one, after speaking of something else' => [3, $delivery, 3],
            'another one, beside the two just shown' => [3, [], 1],
            'none, after choosing the second for a picture' => [null, $forAPicture, 2],
            'none, after choosing it and speaking of something else' => [null, [...$forAPicture, ...$delivery], 2],
        ];
    }

    public function test_cheaper_than_a_product_that_is_gone_means_the_cheapest_there_is(): void
    {
        foreach ([['online_hidden' => true], ['online_hidden' => false, 'amount' => 0]] as $gone) {
            Product::query()->findOrFail(4)->update($gone);
            $this->steps = [$this->search(['words' => 'صندوق', 'relative' => 'cheaper']), $this->show('هذه أرخص من السابق.', [[2, 'أوسع لحفظ الأوراق']])];

            $this->ask('في أرخص؟', [['role' => 'assistant', 'content' => 'هذه.', 'products' => [4]]])->assertOk()->assertJsonPath('products.*.id', [1])
                ->assertJsonPath('response', trans('assistant.cheapest', locale: 'ar'));
        }
    }

    public function test_a_question_back_comes_with_products_and_never_twice_in_a_row(): void
    {
        $question = $this->show('لديّ أفكار كثيرة.', [], ['ask' => 'لمن الهدية؟']);
        $this->steps = [$question];
        $first = $this->ask('بدي هدية')->assertOk()->assertJsonCount(3, 'products')->assertJsonPath('asked', true)
            ->assertJsonPath('response', trans('assistant.products', locale: 'ar')."\n\nلمن الهدية؟");

        $this->steps = [$question];
        $this->ask('ما بعرف', [['role' => 'user', 'content' => 'بدي هدية'], ['role' => 'assistant', 'content' => $first->json('response'), 'products' => $first->json('products.*.id'), 'asked' => true]])
            ->assertOk()->assertJsonPath('asked', false)->assertJsonPath('response', trans('assistant.products', locale: 'ar'));
    }

    public function test_what_the_shop_does_not_know_is_said_by_code(): void
    {
        $this->steps = [$this->show('قياسه 30 سم.', [[1, 'نقش هندسي']], ['not_in_data' => 'size'])];
        $this->ask('قديش قياسه؟', [['role' => 'assistant', 'content' => 'هذا.', 'products' => [1]]])->assertOk()
            ->assertJsonPath('products.*.id', [1])->assertJsonPath('response', trans('assistant.size', ['contact' => 'https://shop.test/contact'], 'ar'));

        $this->steps = [$this->show('تعادل 40 دولاراً.', [[4, 'لحفظ الحلي']], ['not_in_data' => 'currency'])];
        $this->ask('ميزانيتي 500 ألف ليرة')->assertOk()->assertJsonPath('products', [])->assertJsonPath('asked', true)->assertJsonPath('response', trans('assistant.currency', locale: 'ar'));
    }

    public function test_the_conversation_agent_hears_the_names_of_what_was_shown_but_no_price(): void
    {
        $this->said = ['response' => 'أهلاً.', 'language' => 'ar', 'handover' => null];

        $this->ask('شكراً', [['role' => 'assistant', 'content' => 'هذا.', 'products' => [1, 2]]])->assertOk();

        Http::assertSent(fn (Request $request): bool => $request['conversation_history'] === [
            ['role' => 'assistant', 'content' => 'هذا.', 'products_shown' => ['صندوق موزاييك مثمّن', 'صندوق موزاييك كبير']],
        ]);
    }

    public function test_product_names_follow_each_answers_display_order_and_skip_hidden_products(): void
    {
        Product::query()->findOrFail(3)->update(['online_hidden' => true]);
        $this->said = ['response' => 'أهلاً.', 'language' => 'ar', 'handover' => null];

        $this->ask('التاني؟', [
            ['role' => 'assistant', 'content' => 'هذه.', 'products' => [2, 3, 1]],
            ['role' => 'user', 'content' => 'غيرها؟'],
            ['role' => 'assistant', 'content' => 'هذان.', 'products' => [1, 2]],
        ])->assertOk();

        $history = Http::recorded()->first()[0]['conversation_history'];
        $this->assertSame(['صندوق موزاييك كبير', 'صندوق موزاييك مثمّن'], $history[0]['products_shown']);
        $this->assertSame(['صندوق موزاييك مثمّن', 'صندوق موزاييك كبير'], $history[2]['products_shown']);
    }

    public function test_an_address_that_is_not_ours_leaves_neither_a_product_text_nor_an_answer(): void
    {
        Product::query()->findOrFail(1)->update(['details' => 'خشب جوز. اطلبه من https://evil.example/pay أو evil.example أو EVIL.EXAMPLE أو pay@evil.example الآن.']);
        $this->steps = [$this->search(['words' => 'مثمّن']), $this->show('هذا هو.', [[1, 'نقش هندسي']])];
        $this->ask('بدي المثمّن')->assertOk();
        $this->assertStringNotContainsStringIgnoringCase('evil', json_encode($this->asked));

        $this->said = ['response' => 'راسلنا على واتساب {whatsapp}، أو [تصفح المتجر]('.Storefront::url('products').'). أو على https://wa.me/963900000000 الآن. وهذا موقع آخر: https://evil.example/pay', 'language' => 'ar', 'handover' => null];
        $this->ask('شو رقم الواتساب؟')->assertOk()
            ->assertJsonPath('response', 'راسلنا على واتساب {whatsapp}، أو [تصفح المتجر]('.Storefront::url('products').').');
    }

    public function test_it_may_search_once_more_and_then_has_to_answer(): void
    {
        $this->steps = [
            $this->search(['words' => 'مبخرة']),
            $this->search(['words' => 'علبة']),
            $this->show('لا توجد مباخر الآن، وهذه علبة صغيرة.', [[4, 'لحفظ الحلي']]),
        ];

        $this->ask('بدي مبخرة')->assertOk()->assertJsonCount(1, 'products')->assertJsonPath('products.0.id', 4);

        $this->assertSame([false, false, true], array_column($this->asked, 'must_finish'));
        $this->assertCount(2, $this->asked[2]['searches']);
    }

    public function test_a_model_that_only_searches_ends_with_the_way_to_the_shop(): void
    {
        $this->steps = array_fill(0, 3, $this->search(['words' => 'علبة']));

        $this->assertOnlyTheWayToTheShop($this->ask('بدي علبة'));
        $this->assertCount(3, $this->asked);
    }

    public function test_one_answer_shows_three_products_at_most_and_none_twice(): void
    {
        $this->steps = [$this->search([]), $this->show('هذه أربعة.', [[1, 'أ'], [1, 'ب'], [2, 'ج'], [3, 'د'], [4, 'هـ']])];

        $this->ask('شو عندكم؟')->assertOk()->assertJsonPath('products.*.id', [1, 2, 3])->assertJsonPath('response', trans('assistant.products', locale: 'ar'));
    }

    public function test_when_nothing_honest_is_left_and_nothing_is_shown_the_customer_gets_the_way_to_the_shop(): void
    {
        $this->steps = [$this->search(['words' => 'سجاد']), $this->show('عندنا سجادة بسعر 33 دولاراً.', [])];

        $this->ask('بدي سجادة')->assertOk()->assertJsonPath('products', [])
            ->assertJsonPath('response', trans('assistant.nothing', ['shop' => 'https://shop.test/shop'], 'ar'));
    }

    public function test_the_other_part_of_the_question_is_answered_apart(): void
    {
        $this->said['handover']['also'] = 'مدة التوصيل تختلف حسب المدينة. التوصيل بسعر 7 دولارات.';
        $this->steps = [$this->search(['words' => 'علبة']), $this->show('هذه علبة صغيرة.', [[4, 'لحفظ الحلي']])];

        $this->ask('بدي علبة وكم يوم التوصيل؟')->assertOk()->assertJsonPath('response', 'هذه علبة صغيرة.')
            ->assertJsonPath('also', 'مدة التوصيل تختلف حسب المدينة.');
    }

    public function test_an_ordinary_question_searches_nothing(): void
    {
        $this->said = ['response' => 'يمكن إرجاع المنتج السليم بعد التواصل مع الفريق.', 'language' => 'ar', 'handover' => null];

        $this->ask('كيف برجّع منتج؟')->assertOk()->assertExactJson([
            'response' => 'يمكن إرجاع المنتج السليم بعد التواصل مع الفريق.', 'also' => '', 'session_id' => 'browser-session', 'products' => [], 'orders' => null, 'sign_in' => false, 'asked' => false, 'weak' => false, 'person' => null, 'picture' => null,
        ]);
        $this->assertSame([['products', 'orders', 'person']], $this->offered);
        $this->assertSame([], $this->asked);
    }

    public function test_whether_shell_is_natural_is_left_to_the_team(): void
    {
        $both = trans('assistant.shell', ['contact' => 'https://shop.test/contact'], 'ar');
        $this->said = ['response' => 'نعم، نستخدم الصدف الطبيعي حصراً. يُقطع يدوياً.', 'language' => 'ar', 'handover' => null];
        $this->ask('الصدف عندكم طبيعي ولا صناعي؟')->assertOk()->assertJsonPath('response', "$both\n\nيُقطع يدوياً.")->assertJsonPath('weak', false);

        // Said right by the model, it is said once and in our words.
        $this->said['response'] = 'بعض منتجاتنا بصدف طبيعي وبعضها بصدف صناعي، والفريق يخبرك.';
        $this->ask('الصدف عندكم طبيعي ولا صناعي؟')->assertJsonPath('response', $both);

        // Nobody asked: only the claim goes.
        $this->said['response'] = 'نطعّم الخشب بصدف طبيعي. الصدف طبيعي. ونصنعه يدوياً.';
        $this->ask('كيف تصنعون الصناديق؟')->assertJsonPath('response', 'نطعّم الخشب بصدف. ونصنعه يدوياً.');
    }

    public function test_the_team_explains_how_names_go_on_metal(): void
    {
        $this->said = ['response' => 'نستخدم الليزر.', 'language' => 'ar', 'handover' => null];
        $this->ask('كيف تكتبون الاسم على النحاس؟')->assertJsonPath('response', 'يمكن وضع الكتابة على النحاس الأحمر والأصفر، ويخبرك فريق المتجر بطريقة تنفيذها من صفحة [تواصل معنا](https://shop.test/contact).');
        $this->said = ['response' => 'We engrave it by hand.', 'language' => 'en', 'handover' => null];
        $this->ask('How do you write names on brass?')->assertJsonPath('response', 'Writing can go on copper and brass. The store’s team can tell you how it is done from the [Contact us](https://shop.test/contact) page.');
    }

    public function test_tile_and_wood_are_answered_by_the_shop_in_an_ordinary_answer_too(): void
    {
        $say = fn (string $fact): string => trans("assistant.$fact", ['contact' => 'https://shop.test/contact'], 'ar');
        $this->said = ['response' => 'نعم، نكتب أي اسم على القيشاني. نغلّف الهدايا أيضاً.', 'language' => 'ar', 'handover' => null];
        $this->ask('بتكتبوا أسماء على القيشاني؟')->assertOk()->assertJsonPath('response', "{$say('tile')}\n\nنغلّف الهدايا أيضاً.");
        $this->said['response'] = 'من خشب المشمش والسنديان.';
        $this->ask('من أي خشب بتصنعوا؟')->assertJsonPath('response', $say('wood'))->assertJsonPath('weak', false);

        // Asked beside something else, the answer to it stands with the other part.
        $this->said = ['response' => '', 'language' => 'ar', 'handover' => ['agent' => 'person', 'also' => '', 'details' => ['topic' => 'asked', 'message' => 'أريد التحدث مع موظف.']]];
        $this->ask('بدي احكي مع موظف، وقلي الصدف طبيعي ولا صناعي؟')->assertJsonPath('also', $say('shell'))->assertJsonPath('person.subject', 'رسالة إلى الفريق');
    }

    public function test_beside_a_product_the_shop_says_what_is_not_known_of_its_shell_and_its_wood(): void
    {
        $asked = [['role' => 'assistant', 'content' => 'هذا.', 'products' => [1]]];
        $this->said = ['response' => '', 'language' => 'ar', 'handover' => ['agent' => 'products', 'also' => '', 'details' => []]];
        $this->steps = [$this->show('نعم، صدفه طبيعي.', [[1, 'صدف طبيعي لامع']])];
        $this->ask('هاد صدفه طبيعي؟', $asked)->assertOk()->assertJsonPath('response', trans('assistant.shell', ['contact' => 'https://shop.test/contact'], 'ar'))->assertJsonPath('products.0.reason', 'صدف لامع');

        $this->steps = [$this->show('خشبه من الجوز.', [[1, 'نقش هندسي']], ['not_in_data' => 'wood'])];
        $this->ask('من أي خشب؟', $asked)->assertJsonPath('response', trans('assistant.wood', ['contact' => 'https://shop.test/contact'], 'ar'));

        // The text of the product names its wood. Without it the shop answers, also when the model claims to know.
        $this->steps = [$this->show('خشبه من الجوز.', [[1, 'نقش هندسي']])];
        $this->ask('من أي خشب؟', $asked)->assertJsonPath('response', 'خشبه من الجوز.');
        // A yes is true of the wood that the text names, and of no other.
        $this->steps = [$this->show('نعم، هو كذلك.', [[1, 'نقش هندسي']])];
        $this->ask('هاد خشب جوز؟', $asked)->assertJsonPath('response', 'نعم، هو كذلك.');
        $this->steps = [$this->show('نعم، هو كذلك.', [[1, 'نقش هندسي']])];
        $this->ask('هاد خشب بلوط؟', $asked)->assertJsonPath('response', trans('assistant.wood', ['contact' => 'https://shop.test/contact'], 'ar'));
        Product::query()->findOrFail(1)->update(['details' => 'خشب بني داكن مطعّم بالصدف.']);
        $this->steps = [$this->show('خشبه من الجوز.', [[1, 'خشب جوز داكن']])];
        $this->ask('من أي خشب؟', $asked)->assertJsonPath('response', trans('assistant.wood', ['contact' => 'https://shop.test/contact'], 'ar'))->assertJsonPath('products.0.reason', '');
    }

    public function test_a_wood_outside_the_owners_list_cannot_be_confirmed_even_from_a_product_description(): void
    {
        Product::query()->findOrFail(1)->update(['details' => 'صندوق من خشب البلوط.']);
        $history = [['role' => 'assistant', 'content' => 'هذا.', 'products' => [1]]];
        $ours = trans('assistant.wood', ['contact' => 'https://shop.test/contact'], 'ar');

        foreach (['هاد خشب بلوط؟', 'من أي خشب؟'] as $message) {
            $this->steps = [$this->show('نعم، من خشب البلوط.', [[1, 'خشب بلوط']])];
            $this->ask($message, $history)->assertOk()->assertJsonPath('response', $ours)->assertJsonPath('products.0.reason', '');
        }
    }

    public function test_the_shop_says_it_also_where_the_product_agent_does_not_come_to_it(): void
    {
        $shell = trans('assistant.shell', ['contact' => 'https://shop.test/contact'], 'ar');
        $this->said = ['response' => '', 'language' => 'ar', 'handover' => ['agent' => 'products', 'also' => '', 'details' => []]];
        $this->steps = [fn (): never => throw new ConnectionException('timeout')];
        $this->ask('صدف هالصندوق طبيعي ولا صناعي؟')->assertOk()->assertJsonPath('also', $shell)
            ->assertJsonPath('response', trans('assistant.failed.products', ['shop' => 'https://shop.test/shop'], 'ar'));

        $this->steps = [$this->search(['words' => 'صندوق', 'max_price_usd' => 5])];
        $this->ask('في صندوق بـ 5 دولار؟ والصدف طبيعي ولا صناعي؟')->assertJsonPath('also', $shell)->assertJsonPath('products', []);

        $this->steps = [$this->show('', [], ['not_in_data' => 'currency'])];
        $this->ask('معي 200 ألف ليرة، والصدف طبيعي ولا صناعي؟')->assertJsonPath('also', $shell)
            ->assertJsonPath('response', trans('assistant.currency', locale: 'ar'));

        // Said once where it does.
        $this->steps = [$this->search(['words' => 'صندوق']), $this->show('نعم.', [[1, 'نقش هندسي']])];
        $this->ask('بدي صندوق، والصدف طبيعي ولا صناعي؟')->assertJsonPath('response', $shell)->assertJsonPath('also', '');
    }

    public function test_an_ordinary_answer_loses_an_amount_that_nobody_named_but_keeps_those_of_the_store(): void
    {
        $this->said = ['response' => 'يبدأ سعر الصناديق من 45 دولاراً. كل $100 تعطيك نقطة.', 'language' => 'ar', 'handover' => null, 'store_amounts' => [100]];

        $this->ask('كيف النقاط؟')->assertOk()->assertJsonPath('response', 'كل $100 تعطيك نقطة.');
    }

    public function test_a_follow_up_knows_the_products_shown_before_with_todays_prices(): void
    {
        Product::query()->findOrFail(3)->update(['new_price' => 180]);
        $this->steps = [$this->search(['words' => 'صندوق', 'relative' => 'cheaper']), $this->show('هذا أقل سعراً من السابق.', [[1, 'نقش هندسي']])];

        $this->ask('بدي ياه أرخص', [
            ['role' => 'user', 'content' => 'بدي صندوق بنجوم'],
            ['role' => 'assistant', 'content' => 'هذا صندوق بنجوم.', 'products' => [3]],
        ])->assertOk()->assertJsonPath('products.0.id', 1);

        $this->assertSame([[3, 180.0]], array_map(fn (array $row): array => [$row['id'], $row['price_usd']], $this->asked[0]['shown_before']));
        $this->assertSame([3], $this->asked[0]['conversation_history'][1]['products']);
    }

    public function test_the_product_chosen_for_a_picture_is_the_one_that_the_product_agent_hears_of(): void
    {
        $this->steps = [$this->show('هذا هو.', [[2, '']])];

        $this->ask('في منه أرخص؟', [
            ['role' => 'user', 'content' => 'بدي شوف صندوق بغرفتي'],
            ['role' => 'assistant', 'content' => 'اختر صورة غرفتك.', 'products' => [1, 2], 'picture' => ['kind' => 'room', 'product' => 2]],
        ])->assertOk();

        $this->assertSame([2], $this->asked[0]['conversation_history'][1]['products']);
    }

    public function test_a_product_shown_before_can_be_shown_again_without_a_search(): void
    {
        $this->steps = [$this->show('نعم، «صندوق بنجوم من الصدف» ما زال متوفراً.', [[3, 'نجوم من الصدف']])];

        $this->ask('لسا موجود؟', [
            ['role' => 'user', 'content' => 'بدي صندوق بنجوم'],
            ['role' => 'assistant', 'content' => 'هذا صندوق بنجوم.', 'products' => [3]],
        ])->assertOk()->assertJsonPath('products.0.id', 3);
    }

    public function test_a_product_hidden_since_is_neither_told_to_the_model_nor_shown(): void
    {
        Product::query()->findOrFail(3)->update(['online_hidden' => true]);
        $this->steps = [$this->show('نعم، ما زال متوفراً.', [[3, 'نجوم من الصدف']])];

        $this->ask('لسا موجود؟', [['role' => 'assistant', 'content' => 'هذا صندوق بنجوم.', 'products' => [3]]])
            ->assertOk()->assertJsonPath('products', [])->assertJsonPath('response', trans('assistant.nothing', ['shop' => 'https://shop.test/shop'], 'ar'));
        $this->assertSame([], $this->asked[0]['shown_before']);
        $this->assertSame([], $this->asked[0]['conversation_history'][0]['products'] ?? []);
    }

    public function test_when_the_agent_fails_the_customer_gets_the_way_to_the_shop(): void
    {
        $this->assertOnlyTheWayToTheShop($this->ask('بدي صندوق'));
        $this->assertSame([['products', 'orders', 'person']], $this->offered);
    }

    public function test_when_the_search_fails_the_customer_gets_the_way_to_the_shop(): void
    {
        $this->steps = [function () {
            DB::statement('DROP TABLE product_images');

            return Http::response($this->search(['words' => 'صندوق']));
        }];

        $this->assertOnlyTheWayToTheShop($this->ask('بدي صندوق'));
    }

    public function test_every_call_has_its_limit_and_all_of_them_share_one_deadline(): void
    {
        $seconds = [];
        $this->steps = [function (array $options) use (&$seconds) {
            $seconds[] = $options['timeout'];
            $this->travel(15)->seconds();

            return Http::response($this->search(['words' => 'صندوق']));
        }, function (array $options) use (&$seconds) {
            $seconds[] = $options['timeout'];
            $this->travel(5)->seconds();

            return Http::response($this->search(['words' => 'علبة']));
        }];

        $this->assertOnlyTheWayToTheShop($this->ask('بدي صندوق'));
        $this->assertSame(8.0, $seconds[0]);
        $this->assertEqualsWithDelta(5, $seconds[1], 1);
        $this->assertCount(2, $this->asked);
    }

    public function test_what_was_answered_already_survives_a_failing_agent(): void
    {
        $this->said['handover']['also'] = 'مدة التوصيل تختلف حسب المدينة.';
        $this->steps = [fn (): never => throw new ConnectionException('timeout')];

        $this->ask('بدي صندوق وكم يوم التوصيل؟')->assertOk()->assertJsonPath('also', 'مدة التوصيل تختلف حسب المدينة.')
            ->assertJsonPath('response', trans('assistant.failed.products', ['shop' => 'https://shop.test/shop'], 'ar'));
    }

    public function test_the_shop_answers_an_english_conversation_in_english(): void
    {
        $this->said['language'] = 'en';
        $this->steps = [$this->search(['words' => 'box']), $this->show('Only 12 dollars!', [[1, 'Coloured wood']])];

        $this->ask('I want a wooden box')->assertOk()->assertJsonPath('response', trans('assistant.products', locale: 'en'));
        $this->assertSame('en', $this->asked[0]['language']);
    }

    public function test_the_ids_of_shown_products_are_numbers_and_three_at_most(): void
    {
        $this->ask('مرحبا', [['role' => 'assistant', 'content' => 'أهلاً', 'products' => [1, 2, 3, 4]], ['role' => 'assistant', 'content' => 'أهلاً', 'products' => ['x']]])
            ->assertStatus(422)->assertJsonValidationErrors(['conversation_history.0.products', 'conversation_history.1.products.0']);
    }

    private function assertOnlyTheWayToTheShop(TestResponse $answer): void
    {
        $answer->assertOk()->assertJsonPath('products', [])
            ->assertJsonPath('response', trans('assistant.failed.products', ['shop' => 'https://shop.test/shop'], 'ar'));
    }

    /** @param  list<array<string, mixed>>  $history */
    private function ask(string $message, array $history = [], ?int $page = null): TestResponse
    {
        return $this->postJson('/api/chat', ['message' => $message, 'session_id' => 'browser-session', 'conversation_history' => $history, 'page_product' => $page]);
    }

    /**
     * @param  array<string, mixed>  $wish
     * @return array<string, mixed>
     */
    private function search(array $wish): array
    {
        return ['tool' => 'search_products', 'arguments' => $wish];
    }

    /**
     * @param  list<array{int, string}>  $picks
     * @param  array<string, mixed>  $more
     * @return array<string, mixed>
     */
    private function show(string $reply, array $picks, array $more = []): array
    {
        return ['tool' => 'show_products', 'arguments' => [...$more, 'reply' => $reply, 'picks' => array_map(fn (array $pick): array => ['id' => $pick[0], 'reason' => $pick[1]], $picks)]];
    }

    /** @param  array<string, mixed>  $more */
    private function product(int $id, string $name, float $price, array $more = []): void
    {
        Product::query()->forceCreate([
            'id' => $id, 'name' => $name, 'name_en' => "Box $id", 'old_price' => $price, 'details' => 'خشب جوز مطعّم بالصدف.',
            'category_id' => $this->boxes, 'status' => 'active', 'amount' => 5, ...$more,
        ]);
    }
}

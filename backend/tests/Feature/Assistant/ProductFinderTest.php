<?php

namespace Tests\Feature\Assistant;

use App\Models\Category;
use App\Models\Product;
use App\Services\assistant\FoundProduct;
use App\Services\assistant\ProductFinder;
use App\Services\assistant\ProductWish;
use App\Services\customers\CategoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** What the assistant's search gives, by the same rules as the shop page (#199). */
class ProductFinderTest extends TestCase
{
    use RefreshDatabase;

    /** @var array<string, int> */
    private array $categories = [];

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['boxes' => 'صناديق موزاييك', 'trays' => 'صواني صدف', 'copper' => 'نحاسيات'] as $key => $name) {
            $this->categories[$key] = Category::query()->create(['name' => $name, 'is_active' => true])->id;
        }
        $this->product(1, 'صندوق موزاييك مثمّن', 95, 'boxes');
        $this->product(2, 'صندوق موزاييك كبير', 150, 'boxes');
        $this->product(3, 'صندوق بنجوم من الصدف', 210, 'boxes');
        $this->product(4, 'صينية مثمّنة مطعّمة بالصدف', 82, 'trays');
        $this->product(5, 'صينية بيضوية', 60, 'trays');
        $this->product(6, 'فانوس نحاسي', 45, 'copper');
    }

    public function test_words_name_the_products_and_the_highest_price_holds(): void
    {
        $this->assertSame([1, 2], $this->within(['words' => 'صندوق', 'max_price' => 150]));
    }

    public function test_a_keychain_that_is_named_after_a_table_is_no_table(): void
    {
        foreach (['tables' => 'طاولات خشب', 'keychains' => 'ميداليات'] as $key => $name) {
            $this->categories[$key] = Category::query()->create(['name' => $name, 'is_active' => true])->id;
        }
        $this->product(7, 'طاولة قهوة', 380, 'tables');
        $this->product(8, 'طاولة جانبية', 360, 'tables');
        $this->product(9, 'ميدالية طاولة زهر', 16, 'keychains');
        $this->product(10, 'ميدالية كف', 14, 'keychains');

        $this->assertSame([8, 7], $this->ids(['words' => 'طاولة', 'order' => 'cheapest']));
        $this->assertSame([], $this->ids(['words' => 'طاولة', 'max_price' => 200]));
        // Asked for by its own kind, it is there; and a word that is the kind of nothing leaves nothing out.
        $this->assertSame([9], $this->ids(['words' => 'طاولة', 'category_ids' => [$this->categories['keychains']]]));
        $this->assertSame([9], $this->ids(['words' => 'زهر']));
        $this->assertSame([1, 4], $this->sorted(['words' => 'مثمّن']));
    }

    public function test_a_category_of_the_shop_and_a_lowest_price_hold_too(): void
    {
        $this->assertSame([4], $this->within(['category_ids' => [$this->categories['trays']], 'min_price' => 70]));
        $this->assertSame([4, 5, 6], $this->sorted(['category_ids' => [$this->categories['trays'], $this->categories['copper']]]));
    }

    public function test_a_use_groups_products_by_the_customers_best_fit_before_the_limit(): void
    {
        $trays = $this->categories['trays'];
        $boxes = $this->categories['boxes'];
        $wish = ['use' => 'carry things to the table', 'words' => '', 'category_ids' => [999, $trays, $boxes, $trays]];

        $this->assertSame([$trays, $trays, $boxes, $boxes, $boxes], array_column($this->find($wish), 'categoryId'));
        $this->assertSame([5, 4, 1, 2, 3], $this->ids([...$wish, 'order' => 'cheapest']));
        $this->assertSame([[5, 'within'], [4, 'above']], $this->marked([...$wish, 'max_price' => 70]));
        $this->assertSame([1, 2, 3], $this->sorted([...$wish, 'words' => 'صندوق']));
    }

    public function test_the_order_is_by_the_price_that_the_customer_pays_now(): void
    {
        Product::query()->findOrFail(3)->update(['new_price' => 50]);

        $this->assertSame([3, 1, 2], $this->ids(['words' => 'صندوق', 'order' => 'cheapest']));
        $this->assertSame([2, 1, 3], $this->ids(['words' => 'صندوق', 'order' => 'dearest']));
        [$reduced] = $this->find(['words' => 'صندوق', 'max_price' => 60]);
        $this->assertSame([50.0, 210.0], [$reduced->price, $reduced->was]);
    }

    public function test_nothing_within_the_budget_gives_the_nearest_ones_and_says_that_they_are_above_it(): void
    {
        $this->assertSame([[1, 'above']], $this->marked(['words' => 'صندوق', 'max_price' => 80]));
    }

    public function test_few_products_within_the_budget_come_first_and_two_at_most_that_are_near_above_it_follow(): void
    {
        $this->product(7, 'صندوق محفور', 110, 'boxes');
        $this->product(8, 'صندوق مربّع', 120, 'boxes');
        $this->product(9, 'صندوق بقفل', 122, 'boxes');

        $this->assertSame([[1, 'within'], [7, 'above'], [8, 'above']], $this->marked(['words' => 'صندوق', 'max_price' => 100, 'order' => 'dearest']));
    }

    public function test_a_price_more_than_a_quarter_away_is_not_near(): void
    {
        $this->assertSame([[1, 'above']], $this->marked(['words' => 'صندوق', 'max_price' => 76]));
        $this->assertSame([], $this->marked(['words' => 'صندوق', 'max_price' => 75]));
    }

    public function test_nothing_above_a_lowest_price_gives_the_nearest_ones_below_it(): void
    {
        $this->assertSame([[4, 'below']], $this->marked(['words' => 'صينية', 'min_price' => 100]));
        $this->assertSame([], $this->marked(['words' => 'صينية', 'min_price' => 500]));
    }

    public function test_words_that_name_nothing_in_the_shop_do_not_empty_the_answer(): void
    {
        $this->assertSame([5, 6], $this->within(['words' => 'أمي عيد ميلاد', 'max_price' => 60, 'order' => 'dearest']));
        $this->assertSame([4, 5], $this->sorted(['words' => 'سيارة', 'category_ids' => [$this->categories['trays']]]));
    }

    public function test_what_customers_may_not_see_or_buy_stays_away(): void
    {
        Product::query()->findOrFail(1)->update(['online_hidden' => true]);
        Product::query()->findOrFail(2)->update(['amount' => 0]);
        Category::query()->findOrFail($this->categories['trays'])->update(['is_active' => false]);

        $this->assertSame([3, 6], $this->sorted([]));
        $this->assertSame([3, 6], $this->sorted(['category_ids' => [$this->categories['trays']]]));
        $this->assertSame([2, 3, 6], $this->sorted(['available_only' => false]));
    }

    public function test_a_sold_out_product_shows_only_when_its_words_name_nothing_else_or_when_asked_for_and_never_with_a_price(): void
    {
        Product::query()->findOrFail(6)->update(['amount' => 0]);

        [$lantern] = $this->find(['words' => 'فانوس']);
        $this->assertSame([6, false, null, null], [$lantern->id, $lantern->available, $lantern->price, $lantern->was]);
        $this->assertSame([1, 2, 3, 4, 5, 6], $this->sorted(['available_only' => false]));
        // Its price would tell itself: it is no answer to a question about a price.
        $this->assertNotContains(6, $this->ids(['words' => 'فانوس', 'max_price' => 50]));
    }

    public function test_a_wide_wish_gives_a_limited_number_of_products_from_every_category(): void
    {
        for ($id = 10; $id < 50; $id++) {
            $this->product($id, 'صندوق رقم '.$id, 100, 'boxes');
        }
        $this->product(100, 'مبخرة نحاسية', 30, 'copper');

        foreach ([[], ['words' => 'أمي عيد ميلاد']] as $wish) {
            $found = $this->ids($wish);
            $this->assertCount(ProductFinder::MOST, $found);
            $this->assertSame([], array_diff([4, 5, 6, 100], $found));
        }
    }

    /** @param  array<string, mixed>  $wish */
    #[DataProvider('nonsense')]
    public function test_a_wish_that_makes_no_sense_is_read_as_far_as_it_does(array $wish): void
    {
        $this->assertSame([1, 2, 3, 4, 5, 6], $this->sorted($wish));
    }

    /** @return array<string, array{array<string, mixed>}> */
    public static function nonsense(): array
    {
        return [
            'nothing' => [[]],
            'wrong kinds' => [['words' => ['x'], 'category_ids' => 'trays', 'min_price' => 'cheap', 'max_price' => [], 'order' => 'random', 'available_only' => 'no']],
            'a category that is not there' => [['category_ids' => [999]]],
            'prices that forbid everything' => [['min_price' => -5, 'max_price' => 0]],
        ];
    }

    /** @param  array<string, mixed>  $more */
    private function product(int $id, string $name, float $price, string $category, array $more = []): Product
    {
        $product = (new Product)->forceFill([
            'id' => $id, 'name' => $name, 'category_id' => $this->categories[$category],
            'old_price' => $price, 'amount' => 5, 'status' => 'active', ...$more,
        ]);
        $product->save();

        return $product;
    }

    /**
     * @param  array<string, mixed>  $wish
     * @return list<FoundProduct>
     */
    private function find(array $wish): array
    {
        return app(ProductFinder::class)->find(ProductWish::fromModel($wish, app(CategoryService::class)->all()->modelKeys()));
    }

    /**
     * @param  array<string, mixed>  $wish
     * @return list<array{int, string}>
     */
    private function marked(array $wish): array
    {
        return array_map(fn (FoundProduct $one): array => [$one->id, $one->budget], $this->find($wish));
    }

    /**
     * @param  array<string, mixed>  $wish
     * @return list<int> without the nearest ones outside the budget
     */
    private function within(array $wish): array
    {
        return array_column(array_filter($this->find($wish), fn (FoundProduct $product): bool => $product->budget === 'within'), 'id');
    }

    /**
     * @param  array<string, mixed>  $wish
     * @return list<int>
     */
    private function sorted(array $wish): array
    {
        return collect($this->ids($wish))->sort()->values()->all();
    }

    /**
     * @param  array<string, mixed>  $wish
     * @return list<int>
     */
    private function ids(array $wish): array
    {
        return array_map(fn (FoundProduct $product): int => $product->id, $this->find($wish));
    }
}

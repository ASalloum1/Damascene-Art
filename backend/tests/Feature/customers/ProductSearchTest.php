<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\SearchesTheShop;
use Tests\TestCase;

/** The shop's search from the database alone, as it answers while no engine runs (#418, ADR 0062). */
class ProductSearchTest extends TestCase
{
    use RefreshDatabase;
    use SearchesTheShop;

    protected function setUp(): void
    {
        parent::setUp();
        $this->openShop();
    }

    public function test_it_finds_what_customers_type(): void
    {
        $this->assertSame([], $this->wrongAnswers());
    }

    public function test_a_single_mistake_anywhere_in_a_word_of_five_letters_or_more_still_finds_the_product(): void
    {
        $mistakes = [
            'صندوق' => ['ندوق', 'صدوق', 'صندو', 'صندوف', 'ثندوق', 'صنذوق', 'صنندوق', 'صندوقه', 'نصدوق', 'صدنوق', 'صندقو'],
            'الصندوق' => ['الصندق', 'الصندوف', 'السندوق'],
            'أغصان' => ['اغصن', 'اغضان', 'اغصاان', 'اعصان'],
            'مجوهرات' => ['مجورهات', 'مجهرات', 'مخوهرات'],
            'octagonal' => ['octogonal', 'octagnal', 'ocatgonal', 'pctagonal'],
            'mirror' => ['miror', 'mirorr', 'nirror', 'mirrror'],
        ];

        foreach ($mistakes as $word => $typed) {
            $right = $this->search($word);
            $this->assertNotSame([], $right, $word);
            foreach ($typed as $mistake) {
                $this->assertSame([], array_diff($right, $this->search($mistake)), "«{$mistake}» does not find what «{$word}» finds.");
            }
        }
    }

    public function test_a_word_with_a_mistake_comes_after_the_same_word_without_one(): void
    {
        Product::query()->findOrFail(20)->update(['name' => 'فانوز للحائط']);

        $this->assertSame([17, 20], $this->search('فانوس'));
        $this->assertSame([20, 17], $this->search('فانوز'));
    }

    public function test_when_no_product_has_every_word_the_first_word_leads(): void
    {
        // No vase is of wood: the vases come first, then what is of wood.
        $this->assertSame([1, 5, 4, 9], $this->search('مزهرية خشب'));
    }

    public function test_in_english_the_last_word_leads(): void
    {
        $this->assertSame([1, 5, 4, 9], $this->search('wooden vase'));
    }

    public function test_a_single_letter_beside_other_words_names_nothing(): void
    {
        $this->assertSame([], $this->search('t-shirt'));
        $this->assertSame([], $this->search('vitamin c'));
        $this->assertSame([], $this->search('ثلاجة ص'));
        $this->assertSame($this->search('box'), $this->search('i want a box'));
    }

    public function test_the_beginning_of_a_word_after_the_article_finds_it(): void
    {
        foreach (['الصن' => 'صن', 'الصد' => 'صد', 'النح' => 'نح', 'الفا' => 'فا'] as $typed => $beginning) {
            $this->assertNotSame([], $this->search($beginning), $beginning);
            $this->assertSame($this->search($beginning), $this->search($typed), $typed);
        }
    }

    public function test_a_word_of_five_letters_with_one_too_many_finds_a_shorter_name(): void
    {
        Product::query()->findOrFail(20)->update(['name' => 'كرسي خيزران']);

        $this->assertSame([20], $this->search('كراسي'));
    }

    public function test_a_search_of_signs_or_linking_words_alone_finds_nothing(): void
    {
        foreach (['%', '_', '!!!', '"', '-', 'من', 'with the'] as $words) {
            $this->assertSame([], $this->search($words), $words);
        }
    }

    public function test_a_long_text_and_broken_characters_are_answered(): void
    {
        $this->search(str_repeat('صندوق خشب ', 400));
        $this->getJson('/api/customers/search?q=%D8%B5%FF%FE')->assertOk();
    }

    public function test_the_words_customers_use_name_one_kind_of_product_only(): void
    {
        $kinds = [];
        foreach (config('product_search.same_words') as $group) {
            foreach ($group as $word) {
                $this->assertArrayNotHasKey($word, $kinds, "«{$word}» stands in two groups.");
                $kinds[$word] = $group[0];
            }
        }

        // One product of each kind, named with the group's first word: any word of the group finds it and no other.
        Product::query()->delete();
        Category::query()->delete();
        $ids = [];
        foreach (array_unique($kinds) as $kind) {
            $ids[$kind] = $this->named(new Product, ['name' => $kind, 'old_price' => 100, 'amount' => 5, 'status' => 'active'])->id;
        }
        foreach ($kinds as $word => $kind) {
            $this->assertSame([$ids[$kind]], $this->search($word), "«{$word}»");
        }
    }

    public function test_the_answer_keeps_its_shape_and_the_words_as_typed(): void
    {
        $data = $this->getJson('/api/customers/search?q='.rawurlencode('الصندوق'))->assertOk()
            ->assertJsonPath('message', 'Search results retrieved successfully.')->json('data');

        $this->assertSame(['query', 'products'], array_keys($data));
        $this->assertSame('الصندوق', $data['query']);
        $this->assertTrue(array_is_list($data['products']));
    }

    public function test_a_category_filter_keeps_the_order_of_the_words(): void
    {
        $mosaic = Product::query()->findOrFail(13)->category_id;

        $this->assertSame([13, 6], $this->search('صندوق موزاييك', "&category_id={$mosaic}"));
    }
}

<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use App\Services\search\ProductSearchIndex;
use App\Services\search\SearchText;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\SearchesTheShop;
use Tests\TestCase;

/**
 * The same shop and searches through the real engine (#418, ADR 0062). `npm run test:search`
 * starts one for it on the laptop; without one, as on GitHub, these tests are skipped.
 */
class ProductSearchLiveTest extends TestCase
{
    use RefreshDatabase;
    use SearchesTheShop;

    protected function setUp(): void
    {
        parent::setUp();
        $url = (string) getenv('SEARCH_CHECK_URL');
        if ($url === '') {
            $this->markTestSkipped('No search engine: run `npm run test:search`.');
        }
        $this->openShop();
        config(['product_search.url' => $url, 'product_search.key' => (string) getenv('SEARCH_CHECK_KEY'), 'queue.default' => 'database']);
    }

    public function test_it_finds_what_customers_type(): void
    {
        $this->artisan('products:sync-search', ['--from-scratch' => true])->assertSuccessful();

        $this->assertSame([], $this->wrongAnswers());
    }

    public function test_a_second_run_has_nothing_to_send(): void
    {
        $index = app(ProductSearchIndex::class);

        $this->assertSame(['products' => 22, 'sent' => 22, 'removed' => 0], $index->sync(fromScratch: true));
        Http::fake(fn ($request) => in_array($request->method(), ['GET'], true) ? null : $this->fail("{$request->method()} {$request->url()}"));
        $this->assertSame(['products' => 22, 'sent' => 0, 'removed' => 0], $index->sync());
    }

    public function test_a_hidden_a_renamed_and_a_deleted_product(): void
    {
        $index = app(ProductSearchIndex::class);
        $index->sync(fromScratch: true);

        Product::query()->findOrFail(17)->update(['name' => 'سراج نحاسي', 'name_en' => 'Oil light']);
        Product::query()->findOrFail(18)->update(['online_hidden' => true]);
        $this->assertSame([19], $this->search('صينية نحاس'));
        $this->assertNotContains(18, $this->search('نحاس'), 'The engine still names it; the shop does not show it.');
        Product::query()->findOrFail(20)->delete();

        $this->assertSame(['products' => 20, 'sent' => 1, 'removed' => 2], $index->sync());
        $this->assertSame([17], $this->search('سراج'));
        $this->assertSame([], $this->search('فانوس'));
        $this->assertSame([], $this->search('ابريق'));
    }

    public function test_an_engine_that_hangs_costs_one_short_wait(): void
    {
        app(ProductSearchIndex::class)->sync(fromScratch: true);
        $engine = (int) getenv('SEARCH_CHECK_PID');
        $this->assertGreaterThan(1, $engine);

        posix_kill($engine, SIGSTOP);
        try {
            $waits = [];
            foreach ([1, 2, 3] as $search) {
                $start = hrtime(true);
                $this->assertSame([15], $this->search('صندوق عنبر'));
                $waits[] = (hrtime(true) - $start) / 1e9;
            }
        } finally {
            posix_kill($engine, SIGCONT);
        }

        $this->assertLessThan(0.8, $waits[0]);
        $this->assertLessThan(0.2, max($waits[1], $waits[2]));
    }

    public function test_every_word_of_every_name_finds_its_product_and_so_does_its_beginning(): void
    {
        app(ProductSearchIndex::class)->sync(fromScratch: true);

        $missed = [];
        foreach (Product::query()->with('category')->get() as $product) {
            $names = [$product->name, $product->english_name, $product->category->name, $product->category->english_name];
            foreach (SearchText::typed(implode(' ', $names)) as $word) {
                foreach (array_unique([$word, mb_substr($word, 0, 3), mb_substr($word, 0, 4)]) as $typed) {
                    if (! in_array($product->id, $this->search($typed), true)) {
                        $missed[] = "{$typed} ({$word}, {$product->id})";
                    }
                }
            }
        }

        $this->assertSame([], $missed);
    }

    public function test_every_single_mistake_in_a_name_of_five_letters_or_more_still_finds_its_product(): void
    {
        app(ProductSearchIndex::class)->sync(fromScratch: true);

        // As close to another product's word: «دائرية» with a mistake, and the beginning of «بنجمة».
        $another = ['بنجم' => 11, 'داريه' => 20];
        $missed = [];
        foreach (Product::query()->get() as $product) {
            foreach (SearchText::typed($product->name.' '.$product->english_name) as $word) {
                foreach (mb_strlen($word) < 5 ? [] : $this->mistakes($word) as $typed) {
                    if (! in_array($product->id, $this->search($typed), true)) {
                        $missed[$typed] = $product->id;
                    }
                }
            }
        }

        ksort($missed);
        $this->assertSame($another, $missed);
    }

    public function test_the_same_words_name_one_kind_of_product_only(): void
    {
        Product::query()->delete();
        Category::query()->delete();
        $ids = [];
        foreach (config('product_search.same_words') as $group) {
            $ids[$group[0]] = $this->named(new Product, ['name' => $group[0], 'old_price' => 100, 'amount' => 5, 'status' => 'active'])->id;
        }
        app(ProductSearchIndex::class)->sync(fromScratch: true);

        foreach (config('product_search.same_words') as $group) {
            foreach ($group as $word) {
                $this->assertSame([$ids[$group[0]]], $this->search($word), $word);
            }
        }
    }

    /** @return list<string> the word with a letter missing, wrong, doubled, or changed places with the next */
    private function mistakes(string $word): array
    {
        $letters = mb_str_split($word);
        $other = preg_match('/[a-z]/', $word) === 1 ? 'q' : 'ث';
        $typed = [];
        foreach ($letters as $at => $letter) {
            $typed[] = implode('', array_diff_key($letters, [$at => true]));
            $typed[] = implode('', array_replace($letters, [$at => $other]));
            $typed[] = implode('', array_replace($letters, [$at => $letter.$letter]));
            if (isset($letters[$at + 1])) {
                $typed[] = implode('', array_replace($letters, [$at => $letters[$at + 1], $at + 1 => $letter]));
            }
        }

        return array_values(array_unique(array_diff($typed, [$word])));
    }
}

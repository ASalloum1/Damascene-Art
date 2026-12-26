<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\SearchesTheShop;
use Tests\TestCase;

/** The shop's search in front of a stand-in for the engine (#418, ADR 0062). The real one: ProductSearchLiveTest. */
class ProductSearchEngineTest extends TestCase
{
    use RefreshDatabase;
    use SearchesTheShop;

    protected function setUp(): void
    {
        parent::setUp();
        $this->openShop();
        config(['product_search.url' => 'http://127.0.0.1:9', 'product_search.key' => 'a-key-for-tests-only']);
    }

    public function test_the_engine_orders_the_products(): void
    {
        $this->engineAnswers([13, 2, 8]);

        $this->assertSame([13, 2, 8], $this->search('الصندوق'));
        Http::assertSentCount(1);
        Http::assertSent(fn (Request $request): bool => $request['q'] === 'صندوق'
            && $request->hasHeader('Authorization', 'Bearer a-key-for-tests-only'));
    }

    public function test_a_product_customers_may_not_see_stays_away_though_the_engine_still_names_it(): void
    {
        $this->engineAnswers([2, 6, 8, 10, 11, 12, 13, 999]);
        Product::query()->findOrFail(2)->update(['online_hidden' => true]);
        Product::query()->findOrFail(6)->update(['status' => 'hidden']);
        Product::query()->findOrFail(10)->delete();
        Category::query()->findOrFail(Product::query()->findOrFail(13)->category_id)->update(['is_active' => false]);
        Product::query()->findOrFail(12)->update(['amount' => 0]);

        $this->assertSame([8, 11], $this->search('صندوق'));
        $this->assertSame([12], $this->search('صندوق', '&sold_out=1'));
    }

    public function test_words_the_engine_finds_nothing_for_are_looked_up_in_the_database(): void
    {
        $this->engineAnswers([]);

        $this->assertSame([15], $this->search('صندوق عنبر'));
        $this->assertSame([], $this->search('سيارة'));
    }

    public function test_the_engine_is_not_asked_for_an_empty_search(): void
    {
        $this->engineAnswers([13]);

        $this->assertSame([], $this->search('من'));
        $this->assertCount(22, $this->search(''));
        Http::assertNothingSent();
    }

    /** @param  \Closure(): mixed  $answer */
    #[DataProvider('failures')]
    public function test_an_engine_that_does_not_answer_is_left_alone_for_a_while(\Closure $answer): void
    {
        Log::spy();
        Http::fake(['*' => $answer]);

        $this->assertSame([15], $this->search('صندوق عنبر'));
        $this->assertSame([9], array_slice($this->search('Wooden bag'), 0, 1));
        Http::assertSentCount(1);
        Log::shouldHaveReceived('warning')->once()->withArgs(fn (string $message, array $context): bool => ! str_contains($message.json_encode($context), 'a-key-for-tests-only'));

        $this->travel(31)->seconds();
        $this->search('صندوق عنبر');
        Http::assertSentCount(2);
    }

    /** @return array<string, array{\Closure(): mixed}> */
    public static function failures(): array
    {
        return [
            'stopped or slow' => [fn () => Http::failedConnection()],
            'broken' => [fn () => Http::response('', 503)],
            'other key' => [fn () => Http::response(['code' => 'invalid_api_key'], 403)],
            'not the engine' => [fn () => Http::response('<html></html>')],
        ];
    }

    public function test_an_engine_without_this_shops_index_is_no_failure(): void
    {
        Log::spy();
        Http::fake(['*' => Http::response(['code' => 'index_not_found'], 404)]);

        $this->assertSame([15], $this->search('صندوق عنبر'));
        $this->assertSame([15], $this->search('صندوق عنبر'));
        Http::assertSentCount(2);
        Log::shouldNotHaveReceived('warning');
    }

    /** @param  array{url: string, key: string}  $settings */
    #[DataProvider('unfinishedSettings')]
    public function test_without_a_url_or_a_key_the_engine_is_not_asked(array $settings): void
    {
        config(['product_search.url' => $settings['url'], 'product_search.key' => $settings['key']]);
        $this->engineAnswers([13]);

        $this->assertSame([15], $this->search('صندوق عنبر'));
        Http::assertNothingSent();
    }

    /** @return array<string, array{array{url: string, key: string}}> */
    public static function unfinishedSettings(): array
    {
        return [
            'no key' => [['url' => 'http://127.0.0.1:9', 'key' => '']],
            'a key the engine refuses' => [['url' => 'http://127.0.0.1:9', 'key' => 'too-short']],
            'no url' => [['url' => '', 'key' => 'a-key-for-tests-only']],
        ];
    }

    public function test_the_key_alone_turns_the_engine_of_this_machine_on(): void
    {
        // An .env from before the engine has no MEILISEARCH_URL, and secrets:sync brings only the key.
        $url = getenv('MEILISEARCH_URL');
        putenv('MEILISEARCH_URL');
        unset($_ENV['MEILISEARCH_URL'], $_SERVER['MEILISEARCH_URL']);
        try {
            $settings = require config_path('product_search.php');
        } finally {
            if ($url !== false) {
                putenv("MEILISEARCH_URL={$url}");
                $_ENV['MEILISEARCH_URL'] = $_SERVER['MEILISEARCH_URL'] = $url;
            }
        }

        $this->assertSame('http://127.0.0.1:7700', $settings['url']);
    }

    /** @param  list<int>  $ids */
    private function engineAnswers(array $ids): void
    {
        Http::fake(['127.0.0.1:9/indexes/*/search' => Http::response(['hits' => array_map(fn (int $id): array => ['id' => $id], $ids)])]);
    }
}

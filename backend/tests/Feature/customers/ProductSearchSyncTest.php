<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Services\admins\DatabaseTableService;
use App\Services\search\ProductSearchIndex;
use App\Services\shared\CategoryNameTranslator;
use App\Services\shared\ProductNameTranslator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Sleep;
use RuntimeException;
use Tests\Concerns\PretendsToBeTheSearchEngine;
use Tests\Concerns\SearchesTheShop;
use Tests\TestCase;

/** The engine's index follows the shop by itself (#418, ADR 0062). */
class ProductSearchSyncTest extends TestCase
{
    use PretendsToBeTheSearchEngine;
    use RefreshDatabase;
    use SearchesTheShop;

    protected function setUp(): void
    {
        parent::setUp();
        config(['queue.default' => 'database', 'services.chatbot.url' => '', 'services.chatbot.api_key' => '']);
        $this->openShop();
        $this->startStandInEngine();
    }

    public function test_the_index_holds_the_words_of_the_names_and_nothing_else(): void
    {
        $store = Store::query()->create(['name' => 'فرع الحميدية', 'address' => 'دمشق', 'phone' => '1']);
        StoreStockBalance::query()->create(['store_id' => $store->id, 'product_id' => 3, 'quantity' => 4, 'reserved_quantity' => 0]);

        $this->artisan('products:sync-search')->expectsOutputToContain('22')->assertSuccessful();

        $this->assertSame(range(1, 22), array_keys($this->indexed()));
        $tray = $this->indexed()[3];
        $this->assertSame(['id', 'name', 'english_name', 'name_other_words', 'category', 'category_english', 'category_other_words'], array_keys($tray));
        $this->assertSame('صينيه مثمنه محفوره ومطعمه صدف', $tray['name']);
        $this->assertSame('carved octagonal tray with shell inlay', $tray['english_name']);
        $this->assertStringNotContainsString('حميديه', json_encode($this->indexed(), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }

    public function test_hidden_products_are_not_in_the_index(): void
    {
        Product::query()->findOrFail(2)->update(['online_hidden' => true]);
        Category::query()->findOrFail(Product::query()->findOrFail(13)->category_id)->update(['is_active' => false]);

        $this->artisan('products:sync-search')->assertSuccessful();

        $this->assertSame([], array_intersect([2, 6, 13], array_keys($this->indexed())));
    }

    public function test_only_what_changed_is_sent_again(): void
    {
        $this->artisan('products:sync-search')->assertSuccessful();
        $this->changes = [];

        $this->artisan('products:sync-search')->assertSuccessful();

        $this->assertSame([], $this->changes);
    }

    public function test_one_command_builds_the_index_from_zero(): void
    {
        $this->artisan('products:sync-search')->assertSuccessful();
        $index = array_key_first($this->indexes);
        $this->indexes[$index]['documents'] = [77 => ['id' => 77, 'name' => 'قديم']];
        $this->changes = [];

        $this->artisan('products:sync-search', ['--from-scratch' => true])->assertSuccessful();

        $this->assertSame('DELETE ', $this->changes[0]);
        $this->assertSame(range(1, 22), array_keys($this->indexed()));
    }

    public function test_a_save_reaches_the_index_in_the_background(): void
    {
        $this->artisan('products:sync-search')->assertSuccessful();

        $changes = [
            'a new product' => [
                fn () => Product::query()->create(['name' => 'مبخرة فضة', 'old_price' => 10, 'amount' => 1, 'status' => 'active']),
                fn (array $index): bool => str_contains(json_encode(array_column($index, 'name'), JSON_UNESCAPED_UNICODE) ?: '', 'مبخره فضه'),
            ],
            'a new name' => [
                fn () => Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']),
                fn (array $index): bool => $index[1]['name'] === 'جره قيشاني',
            ],
            'a new English name' => [
                fn () => Product::query()->findOrFail(1)->update(['name_en' => 'Tall jar']),
                fn (array $index): bool => $index[1]['english_name'] === 'tall jar',
            ],
            'another category' => [
                fn () => Product::query()->findOrFail(1)->update(['category_id' => Product::query()->findOrFail(17)->category_id]),
                fn (array $index): bool => $index[1]['category'] === $index[17]['category'],
            ],
            'a hidden product' => [
                fn () => Product::query()->findOrFail(1)->update(['online_hidden' => true]),
                fn (array $index): bool => ! isset($index[1]),
            ],
            'a renamed category' => [
                fn () => Category::query()->findOrFail(Product::query()->findOrFail(17)->category_id)->update(['name' => 'معادن']),
                fn (array $index): bool => $index[17]['category'] === 'معادن' && $index[18]['category'] === 'معادن',
            ],
            'a hidden category' => [
                fn () => Category::query()->findOrFail(Product::query()->findOrFail(17)->category_id)->update(['is_active' => false]),
                fn (array $index): bool => ! isset($index[17]) && ! isset($index[18]),
            ],
            'a deleted product' => [
                fn () => Product::query()->findOrFail(20)->delete(),
                fn (array $index): bool => ! isset($index[20]),
            ],
            'a deleted category' => [
                fn () => Category::query()->findOrFail(Product::query()->findOrFail(21)->category_id)->delete(),
                fn (array $index): bool => $index[21]['category'] === '',
            ],
        ];

        foreach ($changes as $what => [$save, $arrived]) {
            $asked = count(Http::recorded());
            $save();
            $this->assertCount($asked, Http::recorded(), "{$what}: the save waited for the engine.");
            $this->assertFalse($arrived($this->indexed()), $what);
            $this->work();
            $this->assertTrue($arrived($this->indexed()), $what);
        }
    }

    public function test_a_translation_that_arrives_reaches_the_index(): void
    {
        $product = Product::query()->create(['name' => 'مبخرة فضة', 'old_price' => 10, 'amount' => 1, 'status' => 'active']);
        $this->work();
        $this->assertSame('', $this->indexed()[$product->id]['english_name']);

        config(['services.chatbot.url' => 'http://127.0.0.1:8', 'services.chatbot.api_key' => 'chatbot-key-for-tests']);
        Http::fake(['127.0.0.1:8/translate/product-name' => Http::response(['name' => 'Silver Censer'])]);
        app(ProductNameTranslator::class)->translate($product->id);
        $this->work();

        $this->assertSame('silver censer', $this->indexed()[$product->id]['english_name']);

        $copper = Category::query()->findOrFail(Product::query()->findOrFail(17)->category_id);
        $copper->update(['name' => 'معادن']);
        $this->work();
        $this->assertSame('', $this->indexed()[17]['category_english']);

        Http::fake(['127.0.0.1:8/translate/category-name' => Http::response(['name' => 'Metalwork'])]);
        app(CategoryNameTranslator::class)->translate($copper->id);
        $this->work();

        $this->assertSame('metalwork', $this->indexed()[17]['category_english']);
    }

    public function test_a_change_the_search_does_not_read_queues_nothing(): void
    {
        Product::query()->findOrFail(1)->update(['old_price' => 5, 'amount' => 2, 'details' => 'جديد']);
        Category::query()->firstOrFail()->update(['position' => 9]);

        $this->assertSame(0, DB::table('jobs')->count());
    }

    public function test_many_saves_queue_one_update(): void
    {
        foreach ([1, 2, 3] as $id) {
            Product::query()->findOrFail($id)->update(['name' => "منتج {$id}"]);
        }

        $this->assertSame(1, DB::table('jobs')->count());
    }

    public function test_a_save_that_is_taken_back_queues_nothing_and_blocks_nothing(): void
    {
        try {
            DB::transaction(function (): void {
                Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);
                throw new RuntimeException('taken back');
            });
        } catch (RuntimeException) {
        }
        $this->assertSame(0, DB::table('jobs')->count());

        Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);
        $this->assertSame(1, DB::table('jobs')->count());
    }

    public function test_a_queue_that_refuses_the_update_neither_fails_the_save_nor_blocks_the_next_one(): void
    {
        Schema::rename('jobs', 'jobs_away');
        Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);
        $this->assertSame('جرة قيشاني', Product::query()->findOrFail(1)->name);

        Schema::rename('jobs_away', 'jobs');
        Product::query()->findOrFail(1)->update(['name' => 'جرة']);
        $this->assertSame(1, DB::table('jobs')->count());
    }

    public function test_an_update_that_was_lost_holds_the_next_ones_up_for_minutes_only(): void
    {
        Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);
        DB::table('jobs')->delete();

        $this->travel(301)->seconds();
        Product::query()->findOrFail(1)->update(['name' => 'جرة']);

        $this->assertSame(1, DB::table('jobs')->count());
    }

    public function test_a_row_the_admin_inserts_past_the_models_reaches_the_index(): void
    {
        app(DatabaseTableService::class)->insertRow(['table_name' => 'products', 'data' => ['name' => 'مبخرة فضة', 'old_price' => 10, 'amount' => 1, 'status' => 'active']]);
        $this->work();

        $this->assertContains('مبخره فضه', array_column($this->indexed(), 'name'));
    }

    public function test_an_update_waits_its_turn_while_another_one_runs(): void
    {
        Sleep::fake(syncWithCarbon: true);
        $running = Cache::store('file')->lock('product-search:sync:'.ProductSearchIndex::name(), 1000);
        $this->assertTrue($running->get());
        $this->artisan('products:sync-search')->expectsOutputToContain('still running')->assertFailed();

        Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);
        $this->work();
        $this->assertSame(1, DB::table('jobs')->count());

        $running->release();
        $this->travel(61)->seconds();
        $this->work();
        $this->assertSame('جره قيشاني', $this->indexed()[1]['name']);
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    public function test_an_outage_is_logged_once(): void
    {
        Log::spy();
        $this->engineRuns = false;
        Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);
        foreach ([1, 2, 3] as $minute) {
            $this->work();
            $this->travel(61)->seconds();
        }

        Log::shouldHaveReceived('warning')->once();
    }

    public function test_the_index_catches_up_when_the_engine_is_back(): void
    {
        $this->engineRuns = false;
        Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);
        foreach ([1, 2, 3, 4, 5] as $minute) {
            $this->work();
            $this->assertSame(1, DB::table('jobs')->count(), "Minute {$minute}");
            Product::query()->findOrFail(5)->update(['name' => "جرة {$minute}"]);
            $this->assertSame(1, DB::table('jobs')->count(), 'A save during the outage queued a second update.');
            $this->travel(61)->seconds();
        }

        $this->engineRuns = true;
        $this->work();

        $this->assertSame('جره قيشاني', $this->indexed()[1]['name']);
        $this->assertSame('جره 5', $this->indexed()[5]['name']);
        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
    }

    public function test_a_search_uses_the_engine_again_as_soon_as_the_index_is_up_to_date(): void
    {
        $this->engineRuns = false;
        $this->search('صندوق');
        $this->engineRuns = true;
        $this->artisan('products:sync-search')->assertSuccessful();

        $asked = count(Http::recorded());
        $this->assertSame([15], $this->search('صندوق عنبر'));

        $this->assertCount($asked + 1, Http::recorded());
    }

    public function test_an_update_the_engine_refuses_is_an_error(): void
    {
        $this->taskError = 'invalid_document_id';

        $this->artisan('products:sync-search')->expectsOutputToContain('invalid_document_id')->assertFailed();
    }

    public function test_the_command_says_what_is_missing(): void
    {
        $this->engineRuns = false;
        $this->artisan('products:sync-search')->expectsOutputToContain('does not answer')->assertFailed();

        config(['product_search.key' => '']);
        $this->artisan('products:sync-search')->expectsOutputToContain('MEILISEARCH_KEY')->assertFailed();
    }

    public function test_without_the_engine_a_save_queues_nothing(): void
    {
        config(['product_search.key' => '']);

        Product::query()->findOrFail(1)->update(['name' => 'جرة قيشاني']);

        $this->assertSame(0, DB::table('jobs')->count());
    }

    /** Runs the jobs that are due, as the worker of `npm run dev` does, however much memory the whole suite holds. */
    private function work(): void
    {
        $this->artisan('queue:work', ['--stop-when-empty' => true, '--sleep' => 0, '--tries' => 1, '--memory' => 8192]);
    }
}

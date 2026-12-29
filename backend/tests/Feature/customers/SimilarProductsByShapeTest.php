<?php

namespace Tests\Feature\customers;

use App\Jobs\RankSimilarProductsByShape;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\Store;
use App\Services\customers\ProductShapeRanking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * Similar products ranked by how much their photos look like the product's
 * primary photo, computed on the queue (ADR 0032).
 */
class SimilarProductsByShapeTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE_URL = 'http://visual-search.internal:18002';

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config([
            'services.visual_search.url' => self::SERVICE_URL,
            'services.visual_search.api_key' => 'test-visual-search-key',
        ]);
        Http::preventStrayRequests();
        Queue::fake();
    }

    public function test_similar_products_follow_the_closest_shape_once_the_background_ranking_is_ready(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->product($store, 'Current Lamp', 100, 'Lamps');
        $currentImage = $this->image($current);
        $brassLamp = $this->product($store, 'Brass Lamp', 110, 'Lamps');
        // Outside the category and the price band, so only its shape can bring it in.
        $roundBox = $this->product($store, 'Round Box', 400, 'Boxes');
        $roundTray = $this->product($store, 'Round Tray', 90, 'Trays');
        $boxImage = $this->image($roundBox);
        $trayImage = $this->image($roundTray);

        // The page answers at once with the category and price rule and leaves the ranking to the queue, once.
        $this->similar($current)->assertJsonPath('data.products.*.id', [$brassLamp->id, $roundTray->id]);
        $this->similar($current)->assertJsonPath('data.products.*.id', [$brassLamp->id, $roundTray->id]);
        Queue::assertPushed(RankSimilarProductsByShape::class, 1);

        $this->fakeSearch([[$currentImage, 0.99], [$trayImage, 0.62], [$boxImage, 0.81]]);
        $this->runQueuedRanking();

        // A gallery photo shows its piece as large as it can: its parts are not looked at.
        Http::assertSent(fn (HttpRequest $request): bool => $request->url() === self::SERVICE_URL.'/api/v1/search' && self::field($request, 'views') === 'whole');
        // Closest shape first, then the rule fills the rest.
        $this->similar($current)->assertJsonPath('data.products.*.id', [$roundBox->id, $roundTray->id, $brassLamp->id]);
        Queue::assertPushed(RankSimilarProductsByShape::class, 1);

        // A day later the ranking has expired: the page falls back and asks for a new one.
        $this->travel(ProductShapeRanking::CACHE_HOURS * 60 + 1)->minutes();
        $this->similar($current)->assertJsonPath('data.products.*.id', [$brassLamp->id, $roundTray->id]);
        Queue::assertPushed(RankSimilarProductsByShape::class, 2);
    }

    public function test_shape_matches_leave_out_the_product_itself_and_hidden_or_sold_out_products(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->product($store, 'Current Lamp', 100, 'Lamps');
        $currentImage = $this->image($current);
        $brassLamp = $this->product($store, 'Brass Lamp', 110, 'Lamps');
        $vase = $this->product($store, 'Round Vase', 500, 'Vases');
        $box = $this->product($store, 'Round Box', 400, 'Boxes');
        $bowl = $this->product($store, 'Round Bowl', 600, 'Bowls');
        $vaseImage = $this->image($vase);
        $boxImage = $this->image($box);
        $bowlImage = $this->image($bowl);

        $this->similar($current);
        $this->fakeSearch([[$currentImage, 0.99], [$vaseImage, 0.95], [$boxImage, 0.9], [$bowlImage, 0.7]]);
        $this->runQueuedRanking();

        // Hidden and sold out after the ranking was cached.
        $vase->forceFill(['status' => 'hidden'])->save();
        $box->forceFill(['amount' => 0])->save();

        $this->similar($current)->assertJsonPath('data.products.*.id', [$bowl->id, $brassLamp->id]);
    }

    /**
     * @return array<string, array{0: string}>
     */
    public static function visualSearchFailures(): array
    {
        return [
            'an error answer' => ['error'],
            'no connection' => ['connection'],
        ];
    }

    #[DataProvider('visualSearchFailures')]
    public function test_the_category_and_price_rule_stays_when_visual_search_fails(string $failure): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->product($store, 'Current Lamp', 100, 'Lamps');
        $this->image($current);
        $brassLamp = $this->product($store, 'Brass Lamp', 110, 'Lamps');
        $this->image($this->product($store, 'Round Box', 400, 'Boxes'));

        $this->similar($current);
        Http::fake([self::SERVICE_URL.'/api/v1/search' => $failure === 'error'
            ? Http::response(['detail' => 'Search failed'], 503)
            : fn () => throw new ConnectionException('Connection refused')]);
        $this->runQueuedRanking();

        $this->similar($current)->assertJsonPath('data.products.*.id', [$brassLamp->id]);
    }

    public function test_a_product_whose_photos_are_not_indexed_keeps_the_rule_and_asks_for_no_ranking(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $pending = $this->product($store, 'Pending Lamp', 100, 'Lamps');
        DB::table('product_image_visual_search_outbox')->insert([
            'product_image_id' => $this->image($pending)->id,
            'revision' => 1,
            'action' => 'upsert',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $withoutPhotos = $this->product($store, 'Bare Lamp', 105, 'Lamps');

        $this->similar($pending)->assertJsonPath('data.products.*.id', [$withoutPhotos->id]);
        $this->similar($withoutPhotos)->assertJsonPath('data.products.*.id', [$pending->id]);
        Queue::assertNothingPushed();
    }

    /** Lists made from the fingerprints of another preparation, or from an index that was half full, must not stay for a day. */
    public function test_an_index_that_is_filled_again_drops_the_rankings_from_before_and_makes_none_until_it_is_full(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->product($store, 'Current Lamp', 100, 'Lamps');
        $currentImage = $this->image($current);
        $brassLamp = $this->product($store, 'Brass Lamp', 110, 'Lamps');
        $box = $this->product($store, 'Round Box', 400, 'Boxes');
        $boxImage = $this->image($box);
        $this->similar($current);
        $this->fakeSearch([[$currentImage, 0.99], [$boxImage, 0.81]]);
        $this->runQueuedRanking();
        $this->similar($current)->assertJsonPath('data.products.*.id', [$box->id, $brassLamp->id]);

        // The index has nothing. The first run sends one photo, and the second one the other.
        $has = [];
        Http::fake(function (HttpRequest $request) use (&$has) {
            if ($request->method() === 'POST') {
                $has[] = (int) self::field($request, 'item_id');
            }

            return Http::response(['items' => $has]);
        });
        $this->artisan('product-images:sync-visual-search', ['--limit' => 1])->assertExitCode(0);
        $this->assertSame([$currentImage->id], $has);
        $this->similar($current)->assertJsonPath('data.products.*.id', [$brassLamp->id]);
        Queue::assertPushed(RankSimilarProductsByShape::class, 1);

        $this->artisan('product-images:sync-visual-search', ['--limit' => 1])->assertExitCode(0);
        $this->assertSame([$currentImage->id, $boxImage->id], $has);
        $this->similar($current)->assertJsonPath('data.products.*.id', [$brassLamp->id]);
        Queue::assertPushed(RankSimilarProductsByShape::class, 2);
    }

    public function test_a_new_photo_of_another_product_leaves_the_rankings_alone(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->product($store, 'Current Lamp', 100, 'Lamps');
        $currentImage = $this->image($current);
        $box = $this->product($store, 'Round Box', 400, 'Boxes');
        $boxImage = $this->image($box);
        $this->similar($current);
        $this->fakeSearch([[$currentImage, 0.99], [$boxImage, 0.81]]);
        $this->runQueuedRanking();
        $new = $this->image($this->product($store, 'Round Vase', 500, 'Vases'));
        DB::table('product_image_visual_search_outbox')->insert(['product_image_id' => $new->id, 'revision' => 1, 'action' => 'upsert', 'created_at' => now(), 'updated_at' => now()]);
        Http::fake(['*' => Http::response(['items' => [$currentImage->id, $boxImage->id]])]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);

        $this->assertDatabaseCount('product_image_visual_search_outbox', 0);
        $this->similar($current)->assertJsonPath('data.products.*.id', [$box->id]);
        Queue::assertPushed(RankSimilarProductsByShape::class, 1);
    }

    public function test_a_new_primary_photo_asks_for_a_new_ranking(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->product($store, 'Current Lamp', 100, 'Lamps');
        $currentImage = $this->image($current);
        $brassLamp = $this->product($store, 'Brass Lamp', 110, 'Lamps');
        $roundBox = $this->product($store, 'Round Box', 400, 'Boxes');
        $boxImage = $this->image($roundBox);

        $this->similar($current);
        $this->fakeSearch([[$currentImage, 0.99], [$boxImage, 0.81]]);
        $this->runQueuedRanking();
        $this->similar($current)->assertJsonPath('data.products.*.id', [$roundBox->id, $brassLamp->id]);

        $currentImage->forceFill(['is_primary' => false, 'sort_order' => 1])->save();
        $this->image($current, 'product-images/current-lamp-new.png');

        $this->similar($current)->assertJsonPath('data.products.*.id', [$brassLamp->id]);
        Queue::assertPushed(RankSimilarProductsByShape::class, 2);
    }

    private function similar(Product $product): TestResponse
    {
        return $this->getJson("/api/customers/products/{$product->id}/similar")->assertOk();
    }

    private function runQueuedRanking(): void
    {
        Queue::pushed(RankSimilarProductsByShape::class)->last()->handle(app(ProductShapeRanking::class));
    }

    private static function field(HttpRequest $request, string $name): ?string
    {
        return collect($request->data())->firstWhere('name', $name)['contents'] ?? null;
    }

    /**
     * @param  list<array{0: ProductImage, 1: float}>  $hits
     */
    private function fakeSearch(array $hits): void
    {
        Http::fake([
            self::SERVICE_URL.'/api/v1/search' => Http::response([
                'query_processed' => true,
                'results_count' => count($hits),
                'results' => array_map(fn (array $hit, int $index): array => [
                    'item_id' => $hit[0]->id,
                    'score' => $hit[1],
                    'rank' => $index + 1,
                ], $hits, array_keys($hits)),
                'response_time_ms' => 12.5,
            ]),
        ]);
    }

    private function image(Product $product, ?string $path = null): ProductImage
    {
        $path ??= 'product-images/'.$this->slug($product->name).'.png';
        Storage::disk('public')->put($path, base64_decode(self::PNG_BASE64, true));

        return ProductImage::query()->create([
            'product_id' => $product->id,
            'image_path' => $path,
            'source' => 'uploaded',
            'is_primary' => true,
            'sort_order' => 0,
        ]);
    }

    private function product(Store $store, string $name, float $price, string $categoryName): Product
    {
        return $this->createLegacyProduct($store, $name, $price, $price, 5, $categoryName);
    }

    private function slug(string $text): string
    {
        return strtolower((string) preg_replace('/[^a-z0-9]+/i', '-', $text));
    }
}

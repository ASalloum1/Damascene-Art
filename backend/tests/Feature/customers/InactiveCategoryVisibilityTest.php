<?php

namespace Tests\Feature\customers;

use App\Jobs\RankSimilarProductsByShape;
use App\Models\Category;
use App\Models\OnlineProductSourcePreference;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\StoreStockBalance;
use App\Services\customers\ProductShapeRanking;
use App\Services\online\OnlineInventoryService;
use Database\Seeders\CatalogSeeder;
use Database\Seeders\E2ECustomerInactiveCategorySeeder;
use Database\Seeders\UserRoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * An inactive category hides itself and its products from every customer surface, and
 * reactivating it brings them back with what was saved (#324, spec #320). The surfaces
 * covered elsewhere: catalog, search, product page, similar products, wishlist, cart and
 * checkout in AdminCategoryTest; the category list in CategoryIndexTest; the scene
 * editor's catalog photo in SceneProxyTest.
 */
class InactiveCategoryVisibilityTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const VISUAL_SEARCH_URL = 'http://visual-search.internal:18002';

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config([
            'services.visual_search.url' => self::VISUAL_SEARCH_URL,
            'services.visual_search.api_key' => 'test-visual-search-key',
        ]);
        Http::preventStrayRequests();
    }

    public function test_customer_product_responses_never_expose_stock_counts(): void
    {
        Queue::fake();
        [$customer] = $this->createCustomer();
        [, , $store] = $this->createStoreManagerWithStore();
        $tray = $this->createLegacyProduct($store, 'Copper Tray');
        $other = $this->createLegacyProduct($store, 'Silver Tray');
        $this->fakeVisualSearch([[$this->image($tray), 0.99]]);
        $this->signInPortal($customer);
        $item = ['product_id' => $tray->id];
        $responses = [
            'details' => $this->postJson('/api/customers/products/details', $item)->assertOk()->assertJsonPath('data.product.id', $tray->id),
            'catalog' => $this->getJson('/api/customers/products')->assertOk()->assertJsonCount(2, 'data.products'),
            'search' => $this->getJson('/api/customers/search?q=Tray')->assertOk()->assertJsonCount(2, 'data.products'),
            'category' => $this->getJson("/api/customers/categories/{$tray->category_id}/products")->assertOk()->assertJsonCount(2, 'data.products'),
            'by category' => $this->postJson('/api/customers/products/by-category', ['category_id' => $tray->category_id])->assertOk()->assertJsonCount(2, 'data.products'),
            'similar' => $this->getJson("/api/customers/products/{$other->id}/similar")->assertOk()->assertJsonPath('data.products.0.id', $tray->id),
            'visual search' => $this->post('/api/visual-search', ['file' => $this->searchPhoto()], ['Accept' => 'application/json'])
                ->assertOk()->assertJsonPath('results.0.product.id', $tray->id),
            'save' => $this->postJson('/api/customers/wish-lists', $item)->assertCreated(),
            'wishlist' => $this->getJson('/api/customers/wish-lists')->assertOk()->assertJsonCount(1, 'data.wish_lists'),
            'add' => $this->postJson('/api/customers/product-carts', $item + ['count' => 3])->assertCreated(),
            'summary' => $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonCount(1, 'data.product_carts'),
        ];
        $tray->update(['amount' => 2]);
        $responses['checkout'] = $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555',
            'country' => 'Syria', 'street' => 'Bab Touma Street', 'city' => 'Damascus', 'zip_code' => '10011',
            'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
            'price_review_token' => $responses['summary']->json('data.price_review_token'),
        ])->assertConflict()->assertJsonPath('data.unavailable_items.0.product_id', $tray->id);

        foreach ($responses as $endpoint => $response) {
            foreach (array_keys(Arr::dot($response->json())) as $key) {
                $this->assertDoesNotMatchRegularExpression('/(^|\.)(amount|available_quantity|quantity|stock|.*stock_(count|quantity|amount)|available_stock|reserved_quantity)$/i', $key, $endpoint);
            }
        }
    }

    public function test_visual_search_leaves_out_an_inactive_category_s_products_until_it_is_reactivated(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $paused = $this->createProduct($store, 'Paused Scarf', categoryName: 'Textiles');
        $visible = $this->createProduct($store, 'Mosaic Mirror');
        $this->fakeVisualSearch([[$this->image($paused), 0.99], [$this->image($visible), 0.8]]);
        $search = fn () => $this->post('/api/visual-search', ['file' => $this->searchPhoto()], ['Accept' => 'application/json'])->assertOk();

        $paused->category->update(['is_active' => false]);
        $search()->assertJsonCount(1, 'results')->assertJsonPath('results.0.product.id', $visible->id);

        $paused->category->update(['is_active' => true]);
        $search()->assertJsonPath('results.*.product.id', [$paused->id, $visible->id]);
    }

    public function test_a_stored_shape_ranking_skips_a_product_whose_category_was_paused_after_ranking(): void
    {
        Queue::fake();
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->createLegacyProduct($store, 'Current Lamp', 100, 100, 5, 'Lamps');
        $currentImage = $this->image($current);
        $scarf = $this->createLegacyProduct($store, 'Round Scarf', 900, 900, 5, 'Textiles');
        $box = $this->createLegacyProduct($store, 'Round Box', 800, 800, 5, 'Boxes');
        $similar = fn () => $this->getJson("/api/customers/products/{$current->id}/similar")->assertOk();

        $similar();
        $this->fakeVisualSearch([[$currentImage, 0.99], [$this->image($scarf), 0.95], [$this->image($box), 0.9]]);
        Queue::pushed(RankSimilarProductsByShape::class)->last()->handle(app(ProductShapeRanking::class));
        $similar()->assertJsonPath('data.products.*.id', [$scarf->id, $box->id]);

        // The cached ranking still names the scarf; serving it applies the rule again.
        $scarf->category->update(['is_active' => false]);
        $similar()->assertJsonPath('data.products.*.id', [$box->id]);

        $scarf->category->update(['is_active' => true]);
        $similar()->assertJsonPath('data.products.*.id', [$scarf->id, $box->id]);
    }

    public function test_custom_and_wholesale_requests_refuse_an_inactive_category_s_product(): void
    {
        [$user] = $this->createCustomer();
        [, , $store] = $this->createStoreManagerWithStore();
        $paused = $this->createProduct($store, 'Paused Scarf', categoryName: 'Textiles');
        $paused->category->update(['is_active' => false]);
        $this->signInPortal($user);

        $line = ['product_id' => $paused->id, 'quantity' => 2];
        $this->getJson('/api/customers/products')->assertOk()->assertJsonCount(0, 'data.products');
        $this->postJson('/api/customers/special-orders', ['type' => 'custom', 'lines' => [$line], 'budget' => 100])
            ->assertUnprocessable()->assertJsonValidationErrors('lines.0.product_id');
        $this->postJson('/api/customers/special-orders', [
            'type' => 'wholesale',
            'lines' => [$line],
            'organization' => ['name' => 'فندق الياسمين', 'type' => 'hotel'],
            'contact' => ['phone' => '+963 944 123 456'],
            'delivery' => ['city' => 'دمشق'],
        ])->assertUnprocessable()->assertJsonValidationErrors('lines.0.product_id');
        $this->assertDatabaseCount('special_orders', 0);

        $paused->category->update(['is_active' => true]);
        $this->getJson('/api/customers/products')->assertOk()->assertJsonPath('data.products.0.id', $paused->id);
        $this->postJson('/api/customers/special-orders', ['type' => 'custom', 'lines' => [$line], 'budget' => 100])
            ->assertCreated();
    }

    public function test_an_inactive_category_s_product_has_no_public_reviews(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $paused = $this->createProduct($store, 'Paused Scarf', categoryName: 'Textiles');
        $paused->category->update(['is_active' => false]);

        $this->getJson("/api/customers/products/{$paused->id}/reviews")->assertNotFound();

        $paused->category->update(['is_active' => true]);
        $this->getJson("/api/customers/products/{$paused->id}/reviews")->assertOk();
    }

    public function test_pausing_a_category_keeps_the_saved_online_source_choices_for_its_return(): void
    {
        $admin = $this->createAdmin();
        [, , $downtown] = $this->createStoreManagerWithStore();
        [, , $coast] = $this->createStoreManagerWithStore('coast@example.com', 'Coast Branch');
        $scarf = $this->createProduct($downtown, 'Paused Scarf', amount: 3, categoryName: 'Textiles');
        StoreStockBalance::query()->create(['product_id' => $scarf->id, 'store_id' => $coast->id, 'quantity' => 4]);
        $this->signInPortal($admin);
        $this->putJson("/api/admin/online-sources/{$coast->id}/status", ['enabled' => true])->assertOk();
        // The online manager's choice: sell the scarf online from Downtown only.
        $this->putJson("/api/admin/products/{$scarf->id}/online-sources/{$coast->id}", ['visible' => false])->assertOk();
        $choices = fn (): array => OnlineProductSourcePreference::query()->where('product_id', $scarf->id)
            ->orderBy('store_id')->get(['store_id', 'visible'])->toArray();
        $saved = $choices();
        $details = fn () => $this->postJson('/api/customers/products/details', ['product_id' => $scarf->id]);
        $details()->assertOk()->assertJsonMissingPath('data.product.amount')->assertJsonPath('data.product.in_stock', true);
        $this->assertSame(3, app(OnlineInventoryService::class)->customerAvailability([$scarf->fresh()])[$scarf->id]);

        $this->putJson("/api/admin/categories/{$scarf->category_id}", ['name' => 'Textiles', 'is_active' => false])->assertOk();
        $details()->assertNotFound();
        $this->assertSame($saved, $choices());
        $this->assertFalse((bool) $scarf->fresh()->online_hidden);

        $this->putJson("/api/admin/categories/{$scarf->category_id}", ['name' => 'Textiles', 'is_active' => true])->assertOk();
        $details()->assertOk()->assertJsonMissingPath('data.product.amount')->assertJsonPath('data.product.in_stock', true);
        $this->assertSame(3, app(OnlineInventoryService::class)->customerAvailability([$scarf->fresh()])[$scarf->id]);
        $this->assertSame($saved, $choices());
    }

    public function test_the_customer_e2e_seed_hides_a_product_that_sells_once_its_category_is_reactivated(): void
    {
        $this->seed([UserRoleSeeder::class, CatalogSeeder::class, E2ECustomerInactiveCategorySeeder::class]);
        $category = Category::query()->where('name', E2ECustomerInactiveCategorySeeder::CATEGORY)->sole();
        $product = Product::query()->where('name', E2ECustomerInactiveCategorySeeder::PRODUCT)->sole();
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        $this->assertFalse($category->is_active);
        $this->getJson('/api/customers/categories')->assertOk()->assertJsonMissing(['id' => $category->id]);
        $this->getJson('/api/customers/search?q=Brocade')->assertOk()->assertJsonCount(0, 'data.products');
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])->assertNotFound();

        $category->update(['is_active' => true]);
        $this->getJson('/api/customers/categories')->assertOk()->assertJsonFragment(['id' => $category->id, 'products_count' => 1]);
        $this->getJson('/api/customers/search?q=Brocade')->assertOk()->assertJsonPath('data.products.0.id', $product->id);
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])->assertCreated();
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonMissingPath('data.product_carts.0.available_quantity')->assertJsonPath('data.product_carts.0.in_stock', true);
        $this->assertSame(5, app(OnlineInventoryService::class)->customerAvailability([$product->fresh()])[$product->id]);
    }

    /**
     * @param  list<array{0: ProductImage, 1: float}>  $hits
     */
    private function fakeVisualSearch(array $hits): void
    {
        Http::fake([
            self::VISUAL_SEARCH_URL.'/api/v1/search' => Http::response([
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

    private function image(Product $product): ProductImage
    {
        $path = 'product-images/product-'.$product->id.'.png';
        Storage::disk('public')->put($path, base64_decode(self::PNG_BASE64, true));

        return ProductImage::query()->create([
            'product_id' => $product->id,
            'image_path' => $path,
            'source' => 'uploaded',
            'is_primary' => true,
            'sort_order' => 0,
        ]);
    }

    private function searchPhoto(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('query.png', base64_decode(self::PNG_BASE64, true));
    }
}

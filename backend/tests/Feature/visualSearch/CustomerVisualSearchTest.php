<?php

namespace Tests\Feature\visualSearch;

use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class CustomerVisualSearchTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE_URL = 'http://visual-search.internal:18002';

    private const QUERY_IMAGE_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['services.visual_search.url' => self::SERVICE_URL]);
        Http::preventStrayRequests();
    }

    public function test_customer_search_groups_all_gallery_hits_by_product_using_the_best_matching_image(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $firstProduct = $this->createProduct($store, 'Mosaic Mirror');
        $secondProduct = $this->createProduct($store, 'Cedar Box', 200, 175, 4, 'Boxes');

        $firstPrimary = $this->createGalleryImage($firstProduct->id, 'product-images/mirror-front.jpg', true, 0);
        $firstSecondary = $this->createGalleryImage($firstProduct->id, 'product-images/mirror-side.jpg', false, 1);
        $secondPrimary = $this->createGalleryImage($secondProduct->id, 'product-images/box-front.jpg', true, 0);

        Http::fake([
            self::SERVICE_URL.'/api/v1/search' => Http::response([
                'query_processed' => true,
                'results_count' => 4,
                'results' => [
                    ['item_id' => $firstPrimary->id, 'score' => 0.81, 'rank' => 1],
                    ['item_id' => 999999, 'score' => 0.99, 'rank' => 2],
                    ['item_id' => $firstSecondary->id, 'score' => 0.96, 'rank' => 3],
                    ['item_id' => $secondPrimary->id, 'score' => 0.96, 'rank' => 4],
                ],
                'response_time_ms' => 12.5,
            ]),
        ]);

        $request = fn (int $page) => $this->post('/api/visual-search', [
            'file' => $this->fakeSearchImage(),
            'page' => $page,
            'per_page' => 1,
        ], ['Accept' => 'application/json']);

        $request(1)
            ->assertOk()
            ->assertJsonPath('service_available', true)
            ->assertJsonPath('pagination.page', 1)
            ->assertJsonPath('pagination.per_page', 1)
            ->assertJsonPath('pagination.total_pages', 2)
            ->assertJsonPath('pagination.total_results', 2)
            ->assertJsonPath('results.0.product.id', $firstProduct->id)
            ->assertJsonPath('results.0.product.name', 'Mosaic Mirror')
            ->assertJsonPath('results.0.product.price', 120)
            ->assertJsonPath('results.0.product.category.id', $firstProduct->category_id)
            ->assertJsonPath('results.0.product_image_id', $firstSecondary->id)
            ->assertJsonPath('results.0.matched_image_url', ProductImagePath::url($firstSecondary->image_path))
            ->assertJsonPath('results.0.similarity_score', 0.96)
            ->assertJsonPath('results.0.rank', 1);

        $request(2)
            ->assertOk()
            ->assertJsonPath('results.0.product.id', $secondProduct->id)
            ->assertJsonPath('results.0.product_image_id', $secondPrimary->id)
            ->assertJsonPath('results.0.rank', 2);

        Http::assertSent(fn ($request): bool => str_ends_with($request->url(), '/api/v1/search'));
        $upstreamRequest = Http::recorded()->first()[0];
        $this->assertStringContainsString('filename="visual-search-query.png"', $upstreamRequest->body());
        $this->assertSame('true', self::multipartValue($upstreamRequest->body(), 'all_matches'));
    }

    public function test_customer_search_reports_service_unavailability_instead_of_an_empty_result(): void
    {
        Http::fake([
            self::SERVICE_URL.'/api/v1/search' => Http::response(['detail' => 'unavailable'], 503),
        ]);

        $this->post('/api/visual-search', [
            'file' => $this->fakeSearchImage(),
            'page' => 1,
            'per_page' => 10,
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('service_available', false)
            ->assertJsonPath('results', [])
            ->assertJsonPath('pagination.total_results', 0);
    }

    public function test_customer_search_result_clicks_are_validated_and_logged(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        Log::spy();

        $this->postJson('/api/visual-search/click', [
            'query_id' => 42,
            'product_id' => $product->id,
            'result_position' => 2,
            'similarity_score' => 0.83,
        ])
            ->assertStatus(202)
            ->assertJsonPath('logged', true);

        Log::shouldHaveReceived('info')->once();
    }

    private function createGalleryImage(int $productId, string $path, bool $primary, int $sortOrder): ProductImage
    {
        return ProductImage::query()->create([
            'product_id' => $productId,
            'image_path' => $path,
            'source' => 'uploaded',
            'is_primary' => $primary,
            'sort_order' => $sortOrder,
        ]);
    }

    private function fakeSearchImage(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent(
            'query.png',
            base64_decode(self::QUERY_IMAGE_BASE64, true),
        );
    }

    private static function multipartValue(string $body, string $name): ?string
    {
        foreach (preg_split('/--[^\\r\\n]+\\r\\n/', $body) ?: [] as $part) {
            if (! str_contains($part, 'name="'.$name.'"')) {
                continue;
            }

            $separator = strpos($part, "\r\n\r\n");
            if ($separator === false) {
                return null;
            }

            $value = substr($part, $separator + 4);
            $value = strstr($value, "\r\n--", true) ?: $value;

            return rtrim($value, "\r\n");
        }

        return null;
    }
}

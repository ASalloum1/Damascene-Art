<?php

namespace Tests\Feature\visualSearch;

use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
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

    private const API_KEY = 'test-visual-search-key';

    private const QUERY_IMAGE_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config([
            'services.visual_search.url' => self::SERVICE_URL,
            'services.visual_search.api_key' => self::API_KEY,
        ]);
        Http::preventStrayRequests();
    }

    public function test_customer_search_groups_all_gallery_hits_by_product_using_the_best_matching_image(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $firstProduct = $this->createProduct($store, 'Mosaic Mirror');
        $secondProduct = $this->createProduct($store, 'Cedar Box', 200, 175, 4, 'Boxes');
        // The result shows the category in the interface language, like the catalog (#327).
        $firstProduct->category->update(['name_en' => 'Mirrors']);
        $firstProduct->update(['name_en' => 'Inlaid Mirror']);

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
            ->assertJsonPath('results.0.product.english_name', 'Inlaid Mirror')
            ->assertJsonPath('results.0.product.price', 120)
            ->assertJsonPath('results.0.product.currency', 'USD')
            ->assertJsonPath('results.0.product.in_stock', true)
            ->assertJsonPath('results.0.product.category.id', $firstProduct->category_id)
            ->assertJsonPath('results.0.product.category.english_name', 'Mirrors')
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
        $this->assertSame([self::API_KEY], $upstreamRequest->header('X-API-Key'));
    }

    public function test_hidden_products_are_left_out_and_sold_out_products_show_only_availability(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $visible = $this->createProduct($store, 'Mosaic Mirror');
        $hidden = $this->createProduct($store, 'Hidden Box');
        $hidden->forceFill(['status' => 'hidden'])->save();
        $onlineHidden = $this->createProduct($store, 'Branch Only Tray');
        $onlineHidden->forceFill(['online_hidden' => true])->save();
        $soldOut = $this->createProduct($store, 'Sold Out Lantern', 150, 120, 0);

        $visibleImage = $this->createGalleryImage($visible->id, 'product-images/mirror.jpg', true, 0);
        $hiddenImage = $this->createGalleryImage($hidden->id, 'product-images/hidden.jpg', true, 0);
        $onlineHiddenImage = $this->createGalleryImage($onlineHidden->id, 'product-images/branch.jpg', true, 0);
        $soldOutImage = $this->createGalleryImage($soldOut->id, 'product-images/lantern.jpg', true, 0);

        Http::fake([
            self::SERVICE_URL.'/api/v1/search' => Http::response([
                'results' => [
                    ['item_id' => $hiddenImage->id, 'score' => 0.99, 'rank' => 1],
                    ['item_id' => $onlineHiddenImage->id, 'score' => 0.98, 'rank' => 2],
                    ['item_id' => $soldOutImage->id, 'score' => 0.9, 'rank' => 3],
                    ['item_id' => $visibleImage->id, 'score' => 0.8, 'rank' => 4],
                ],
            ]),
        ]);

        $this->post('/api/visual-search', ['file' => $this->fakeSearchImage()], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonCount(2, 'results')
            ->assertJsonPath('pagination.total_results', 2)
            ->assertJsonPath('results.0.product.name', 'Sold Out Lantern')
            ->assertJsonMissingPath('results.0.product.amount')
            ->assertJsonMissingPath('results.1.product.amount')
            ->assertJsonPath('results.0.product.in_stock', false)
            ->assertJsonPath('results.1.product.name', 'Mosaic Mirror')
            ->assertJsonPath('results.1.product.in_stock', true);
    }

    public function test_an_empty_upstream_result_is_a_successful_no_match(): void
    {
        Http::fake([self::SERVICE_URL.'/api/v1/search' => Http::response(['results' => [], 'min_score' => 0.3])]);

        $this->post('/api/visual-search', ['file' => $this->fakeSearchImage()], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('service_available', true)
            ->assertJsonPath('results', [])
            ->assertJsonPath('pagination.total_results', 0);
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
            ->assertStatus(503)
            ->assertJsonPath('service_available', false)
            ->assertJsonPath('code', 'visual_search_unavailable')
            ->assertJsonPath('message', 'خدمة البحث البصري غير متاحة حالياً. حاول مجدداً بعد قليل.')
            ->assertJsonPath('results', [])
            ->assertJsonPath('pagination.total_results', 0);
    }

    public function test_an_unreachable_or_unconfigured_service_is_unavailable(): void
    {
        Http::fake([self::SERVICE_URL.'/api/v1/search' => fn () => throw new ConnectionException('refused')]);

        $this->post('/api/visual-search', ['file' => $this->fakeSearchImage()], ['Accept' => 'application/json'])
            ->assertStatus(503)
            ->assertJsonPath('code', 'visual_search_unavailable');

        config(['services.visual_search.url' => '']);

        $this->post('/api/visual-search', ['file' => $this->fakeSearchImage()], ['Accept' => 'application/json'])
            ->assertStatus(503)
            ->assertJsonPath('service_available', false);
    }

    public function test_unsupported_files_get_an_arabic_422_without_calling_the_service(): void
    {
        Http::fake();

        // No Accept header: the browser client must still get JSON, not a redirect.
        $this->post('/api/visual-search', [
            'file' => UploadedFile::fake()->createWithContent('notes.txt', 'plain text, not an image'),
        ])
            ->assertStatus(422)
            ->assertJsonPath('code', 'unsupported_file')
            ->assertJsonPath('message', 'نوع الملف غير مدعوم. اختر صورة بصيغة JPEG أو PNG أو WebP.');

        $this->post('/api/visual-search', [], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'unsupported_file');

        Http::assertNothingSent();
    }

    public function test_out_of_range_paging_is_clamped_instead_of_blaming_the_photo(): void
    {
        Http::fake([self::SERVICE_URL.'/api/v1/search' => Http::response(['results' => []])]);

        $this->post('/api/visual-search', [
            'file' => $this->fakeSearchImage(),
            'page' => 0,
            'per_page' => 'abc',
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('pagination.page', 1)
            ->assertJsonPath('pagination.per_page', 1);
    }

    public function test_files_over_ten_megabytes_get_an_arabic_413(): void
    {
        Http::fake();
        $message = 'حجم الصورة أكبر من 10 ميجابايت. اختر صورة أصغر.';

        $this->post('/api/visual-search', [
            'file' => UploadedFile::fake()->create('huge.png', 10241, 'image/png'),
        ], ['Accept' => 'application/json'])
            ->assertStatus(413)
            ->assertJsonPath('code', 'file_too_large')
            ->assertJsonPath('message', $message);

        // PHP refused the upload because it exceeds upload_max_filesize.
        $path = tempnam(sys_get_temp_dir(), 'vs');
        file_put_contents($path, '');
        $this->post('/api/visual-search', [
            'file' => new UploadedFile($path, 'huge.jpg', 'image/jpeg', UPLOAD_ERR_INI_SIZE, true),
        ], ['Accept' => 'application/json'])
            ->assertStatus(413)
            ->assertJsonPath('code', 'file_too_large');

        Http::assertNothingSent();
    }

    public function test_a_request_body_over_post_max_size_gets_the_arabic_413(): void
    {
        $this->withServerVariables(['CONTENT_LENGTH' => (string) (PHP_INT_MAX)])
            ->post('/api/visual-search', [], ['Accept' => 'application/json'])
            ->assertStatus(413)
            ->assertJsonPath('code', 'file_too_large')
            ->assertJsonPath('message', 'حجم الصورة أكبر من 10 ميجابايت. اختر صورة أصغر.');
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

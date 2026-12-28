<?php

namespace Tests\Feature\visualSearch;

use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use App\Services\shared\ProductImageGalleryService;
use App\Support\ProductImagePath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SeededCatalogImagesTest extends TestCase
{
    use RefreshDatabase;

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    public function test_every_seeded_product_image_is_a_distinct_jpeg_in_public_storage(): void
    {
        Storage::fake('public');

        $this->seed();

        $products = Product::query()->orderBy('id')->get();
        $this->assertNotEmpty($products);
        $hashes = [];
        foreach ($products as $product) {
            // Staff apps load a stored path as is, so a bare file name would 404.
            $this->assertStringStartsWith('/storage/', (string) $product->image, $product->name);
            $path = ProductImagePath::resolveStoragePath((string) $product->image);
            $this->assertTrue(Storage::disk('public')->exists($path), "{$product->name} has no file at {$path}.");
            $bytes = Storage::disk('public')->get($path);
            $this->assertSame('image/jpeg', (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes), $product->name);
            $hashes[$path] = hash('sha256', $bytes);
        }

        // Visual search tells products apart by their pixels.
        $this->assertSame(count($hashes), count(array_unique($hashes)));
    }

    public function test_seeding_keeps_an_image_file_that_already_exists(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('mosaic-mirror.jpg', 'existing bytes');

        $this->seed();

        $this->assertSame('existing bytes', Storage::disk('public')->get('mosaic-mirror.jpg'));
    }

    public function test_seeded_catalogue_galleries_sync_to_visual_search(): void
    {
        Storage::fake('public');
        config([
            'services.visual_search.url' => 'http://visual-search.internal:18002',
            'services.visual_search.api_key' => 'test-visual-search-key',
        ]);
        Http::preventStrayRequests();
        $this->seed();
        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $gallery = app(ProductImageGalleryService::class);
        $products = Product::query()->orderBy('id')->get();

        // A staff upload turns the seeded products.image into the gallery's
        // primary row and queues both images for indexing.
        foreach ($products as $product) {
            $gallery->upload($product, [
                UploadedFile::fake()->createWithContent('extra.png', base64_decode(self::PNG_BASE64, true)),
            ], $admin);
        }
        $images = ProductImage::query()->get();
        $this->assertCount(2 * $products->count(), $images);
        foreach ($images as $image) {
            $this->assertTrue(Storage::disk('public')->exists(ProductImagePath::resolveStoragePath($image->image_path)), $image->image_path);
        }
        Http::fake(['*' => Http::response(['indexed' => true], 201)]);

        $this->artisan('product-images:sync-visual-search', ['--limit' => 1000])->assertExitCode(0);

        $this->assertCount($images->count(), Http::recorded(fn ($request): bool => $request->method() === 'POST'));
        $this->assertSame(0, DB::table('product_image_visual_search_outbox')->count());
    }
}

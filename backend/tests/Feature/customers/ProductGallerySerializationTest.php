<?php

namespace Tests\Feature\customers;

use App\Models\ProductImage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductGallerySerializationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_details_show_all_five_images_primary_first_then_staff_order(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $disk = Storage::disk('public');
        $bytes = file_get_contents(base_path('../frontend/Admin-panel/tests/fixtures/product-request.png'));
        // Insertion order, staff order and customer order are all different.
        foreach ([4, 1, 3, 0, 2] as $position) {
            $path = "product-images/view-{$position}.png";
            $disk->put($path, $bytes);
            $product->productImages()->create([
                'image_path' => $path,
                'source' => 'uploaded',
                'is_primary' => $position === 2,
                'sort_order' => $position,
            ]);
        }

        $this->postJson('/api/customers/products/details', ['product_id' => $product->id])
            ->assertOk()
            ->assertJsonPath('data.product.images', [
                $disk->url('product-images/view-2.png'),
                $disk->url('product-images/view-0.png'),
                $disk->url('product-images/view-1.png'),
                $disk->url('product-images/view-3.png'),
                $disk->url('product-images/view-4.png'),
            ]);
    }

    public function test_customer_gallery_is_primary_first_and_uses_gallery_rows_only(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => 'stale-legacy-image.jpg'])->save();
        $primary = ProductImage::query()->create([
            'product_id' => $product->id,
            'image_path' => 'product-images/front.jpg',
            'source' => 'uploaded',
            'is_primary' => true,
            'sort_order' => 0,
        ]);
        $secondary = ProductImage::query()->create([
            'product_id' => $product->id,
            'image_path' => 'product-images/side.jpg',
            'source' => 'uploaded',
            'is_primary' => false,
            'sort_order' => 1,
        ]);

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.image', 'stale-legacy-image.jpg')
            ->assertJsonPath('data.products.0.images', [
                Storage::disk('public')->url($primary->image_path),
                Storage::disk('public')->url($secondary->image_path),
            ]);

        $this->postJson('/api/customers/products/details', ['id' => $product->id])
            ->assertOk()
            ->assertJsonPath('data.product.images.0', Storage::disk('public')->url($primary->image_path))
            ->assertJsonPath('data.product.images.1', Storage::disk('public')->url($secondary->image_path))
            ->assertJsonMissingPath('data.product.images.2');
    }
}

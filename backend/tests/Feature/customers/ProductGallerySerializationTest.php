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

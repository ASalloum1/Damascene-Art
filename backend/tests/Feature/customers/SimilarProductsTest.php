<?php

namespace Tests\Feature\customers;

use App\Models\Product;
use App\Models\Store;
use App\Services\customers\CustomerPortalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class SimilarProductsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_similar_products_come_from_the_same_category_then_the_closest_price_within_20_percent(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->product($store, 'Current Lamp', 100, categoryName: 'Lamps');

        $sameCategoryClose = $this->product($store, 'Brass Lamp', 110, categoryName: 'Lamps');
        $sameCategoryFar = $this->product($store, 'Grand Lamp', 300, categoryName: 'Lamps');
        $this->product($store, 'Sold Out Lamp', 95, amount: 0, categoryName: 'Lamps');
        $this->product($store, 'Hidden Lamp', 100, categoryName: 'Lamps')->forceFill(['status' => 'hidden'])->save();
        $this->product($store, 'Offline Lamp', 105, categoryName: 'Lamps')->forceFill(['online_hidden' => true])->save();

        $otherCategoryClosest = $this->product($store, 'Copper Tray', 90, categoryName: 'Trays');
        $otherCategoryClose = $this->product($store, 'Silver Tray', 115, categoryName: 'Trays');
        $this->product($store, 'Mosaic Box', 118, categoryName: 'Boxes');
        $this->product($store, 'Inlaid Table', 200, categoryName: 'Tables');

        $this->getJson("/api/customers/products/{$current->id}/similar")
            ->assertOk()
            ->assertJsonPath('data.products.*.id', [
                $sameCategoryClose->id,
                $sameCategoryFar->id,
                $otherCategoryClosest->id,
                $otherCategoryClose->id,
            ])
            ->assertJsonPath('data.products.0.name', 'Brass Lamp')
            ->assertJsonPath('data.products.0.price', 110)
            ->assertJsonPath('data.products.0.category.name', 'Lamps');
    }

    public function test_a_product_from_another_category_is_similar_only_within_the_price_band(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $band = CustomerPortalService::SIMILAR_PRICE_BAND;
        $current = $this->product($store, 'Current Lamp', 100, categoryName: 'Lamps');

        $atLowEdge = $this->product($store, 'Low Edge Tray', 100 * (1 - $band), categoryName: 'Trays');
        $atHighEdge = $this->product($store, 'High Edge Box', 100 * (1 + $band), categoryName: 'Boxes');
        $this->product($store, 'Cheap Coaster', 100 * (1 - $band) - 1, categoryName: 'Coasters');
        $this->product($store, 'Inlaid Table', 100 * (1 + $band) + 1, categoryName: 'Tables');

        // Fewer than SIMILAR_LIMIT qualify, so only the band keeps the last two out.
        $this->getJson("/api/customers/products/{$current->id}/similar")
            ->assertOk()
            ->assertJsonPath('data.products.*.id', [$atLowEdge->id, $atHighEdge->id]);
    }

    public function test_a_product_with_no_category_skips_the_same_category_step(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $current = $this->uncategorized($store, 'Loose Lantern', 100);
        // Uncategorized too, but far outside the price band: no category to share, so not similar.
        $this->uncategorized($store, 'Loose Chest', 400);
        $uncategorizedClose = $this->uncategorized($store, 'Loose Coaster', 115);
        $categorizedClosest = $this->product($store, 'Copper Tray', 95, categoryName: 'Trays');

        // Only the price band applies, closest price first, whatever the candidate's category.
        $this->getJson("/api/customers/products/{$current->id}/similar")
            ->assertOk()
            ->assertJsonPath('data.products.*.id', [$categorizedClosest->id, $uncategorizedClose->id]);
    }

    public function test_a_product_customers_cannot_see_has_no_similar_products(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $hidden = $this->product($store, 'Hidden Lamp', 100);
        $hidden->forceFill(['status' => 'hidden'])->save();

        $this->getJson("/api/customers/products/{$hidden->id}/similar")->assertNotFound();
        $this->getJson('/api/customers/products/999999/similar')->assertNotFound();
    }

    private function product(Store $store, string $name, float $price, int $amount = 5, string $categoryName = 'Lamps'): Product
    {
        return $this->createProduct($store, $name, $price, $price, $amount, $categoryName);
    }

    private function uncategorized(Store $store, string $name, float $price): Product
    {
        $product = $this->product($store, $name, $price);
        $product->forceFill(['category_id' => null])->save();

        return $product;
    }
}

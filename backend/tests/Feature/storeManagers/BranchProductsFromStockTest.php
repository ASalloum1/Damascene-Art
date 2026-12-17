<?php

namespace Tests\Feature\storeManagers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * A location's products are the ones with a balance row there, even at 0
 * (ADR 0043). The category never places a product in a branch.
 */
class BranchProductsFromStockTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const TAB = '5b0c7b52-1b8f-4a39-9a54-2f3a8c1d9e10';

    public function test_pos_finds_drafts_and_sells_an_uncategorized_product_held_in_the_branch(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->stockedProduct($store, 'Loose Brass Bell', null, 3);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonPath('data.products.0.category', null);
        $this->getJson('/api/store-manager/pos/products?search=Brass')
            ->assertOk()
            ->assertJsonCount(1, 'data.products')
            ->assertJsonPath('data.products.0.available_quantity', 3);

        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', [
            'tab_id' => self::TAB, 'revision' => 0, 'product_id' => $product->id, 'quantity' => 2,
        ])->assertOk()->assertJsonPath('lines.0.product_id', $product->id);
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB])
            ->assertOk()
            ->assertJsonPath('products.0.id', $product->id);
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => self::TAB, 'revision' => 1])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/sale', [
            'tab_id' => self::TAB, 'revision' => 1, 'confirmation_key' => (string) Str::uuid(), 'prices' => [],
        ])->assertCreated();

        $this->assertSame(1, (int) StoreStockBalance::query()->where('store_id', $store->id)->where('product_id', $product->id)->value('quantity'));
    }

    public function test_pos_sells_a_product_of_an_inactive_category_and_ignores_the_category_branch(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $paused = Category::query()->create(['name' => 'أقمشة موقوفة', 'is_active' => false]);
        $sold = $this->stockedProduct($store, 'Paused Silk Scarf', $paused, 2);
        // The old link alone no longer places a product in the branch.
        $linkedOnly = Category::query()->create(['name' => 'Old Branch Category', 'store_id' => $store->id]);
        $notHere = Product::query()->create([
            'category_id' => $linkedOnly->id, 'name' => 'Paused Linked Tray', 'old_price' => 10, 'amount' => 4, 'status' => 'active',
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search=Paused')
            ->assertOk()
            ->assertJsonCount(1, 'data.products')
            ->assertJsonPath('data.products.0.id', $sold->id)
            ->assertJsonPath('data.products.0.category', 'أقمشة موقوفة');

        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', [
            'tab_id' => self::TAB, 'revision' => 0, 'product_id' => $notHere->id, 'quantity' => 1,
        ])->assertNotFound();
        $this->putJson('/api/store-manager/pos/draft/line', [
            'tab_id' => self::TAB, 'revision' => 0, 'product_id' => $sold->id, 'quantity' => 2,
        ])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => self::TAB, 'revision' => 1])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/sale', [
            'tab_id' => self::TAB, 'revision' => 1, 'confirmation_key' => (string) Str::uuid(), 'prices' => [],
        ])->assertCreated();

        $this->assertSame(0, (int) StoreStockBalance::query()->where('product_id', $sold->id)->value('quantity'));
    }

    private function stockedProduct(Store $store, string $name, ?Category $category, int $quantity): Product
    {
        $product = Product::query()->create([
            'category_id' => $category?->id,
            'name' => $name,
            'old_price' => 40,
            'new_price' => 35,
            'amount' => 0,
            'status' => 'active',
        ]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => $quantity]);

        return $product;
    }
}

<?php

namespace Tests\Feature\categories;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use Database\Seeders\E2ECategoryStatesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * #328: the customer and branch E2E stacks hold an inactive category and an
 * uncategorized product, each in a branch's stock.
 */
class E2ECategoryStatesSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_an_inactive_category_and_an_uncategorized_product_in_branch_stock(): void
    {
        Storage::fake('public');
        $this->seed();
        $this->seed(E2ECategoryStatesSeeder::class);

        $paused = Category::query()->where('is_active', false)->sole();
        $this->assertNotSame('', trim((string) $paused->name_en));
        $pausedProduct = Product::query()->where('category_id', $paused->id)->sole();
        $looseProduct = Product::query()->whereNull('category_id')->sole();

        // Both sit in Downtown's stock, so its POS sells them.
        $downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $this->signInPortal(StoreManager::query()->with('user')->findOrFail($downtown->store_manager_id)->user);
        foreach ([$pausedProduct, $looseProduct] as $product) {
            $found = collect($this->getJson('/api/store-manager/pos/products?search='.urlencode($product->name))->assertOk()->json('data.products'));
            $this->assertSame([$product->id], $found->pluck('id')->all());
        }

        // Online, the uncategorized product sells; the inactive category's product is available
        // too, so only its category can hide it.
        $this->assertGreaterThan(0, (int) $this->postJson('/api/customers/products/details', ['product_id' => $looseProduct->id])->assertOk()->json('data.product.amount'));
        $this->assertSame(0, (int) Product::query()->whereKey([$pausedProduct->id, $looseProduct->id])->sum('amount'));
        $this->assertTrue($pausedProduct->stockBalances()->where('store_id', $downtown->id)->where('quantity', '>', 0)->exists());
    }
}

<?php

namespace Tests\Feature\categories;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use Database\Seeders\E2EInactiveCategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * #328: the customer and branch E2E stacks hold an inactive category whose product
 * sits in a branch's stock. The seed adds no product a customer can see, so the
 * shop pages the other journeys pin stay as they were.
 */
class E2EInactiveCategorySeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_an_inactive_category_with_a_branch_product_and_no_visible_product(): void
    {
        Storage::fake('public');
        $this->seed();
        $shopBefore = $this->shopProductIds();

        $this->seed(E2EInactiveCategorySeeder::class);

        $paused = Category::query()->where('is_active', false)->sole();
        $this->assertNotSame('', trim((string) $paused->name_en));
        $product = Product::query()->where('category_id', $paused->id)->sole();
        $this->assertSame($shopBefore, $this->shopProductIds());

        // Downtown holds it and its POS sells it.
        $downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $this->signInPortal(StoreManager::query()->with('user')->findOrFail($downtown->store_manager_id)->user);
        $found = $this->getJson('/api/store-manager/pos/products?search='.urlencode($product->name))->assertOk()->json('data.products');
        $this->assertSame([$product->id], collect($found)->pluck('id')->all());

        // Online it has stock to sell, so only its category hides it.
        $this->assertTrue($product->stockBalances()->where('store_id', $downtown->id)->where('quantity', '>', 0)->exists());
        $this->assertTrue($product->onlineSourcePreferences()->where('store_id', $downtown->id)->where('visible', true)->exists());
    }

    /** @return list<int> */
    private function shopProductIds(): array
    {
        return collect($this->getJson('/api/customers/products?per_page=100')->assertOk()->json('data.products'))->pluck('id')->sort()->values()->all();
    }
}

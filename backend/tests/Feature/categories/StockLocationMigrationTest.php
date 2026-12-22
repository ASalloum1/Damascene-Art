<?php

namespace Tests\Feature\categories;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Services\online\OnlineInventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #321 data migration (ADR 0043): before categories stop placing products, each
 * product gets a balance row at its category's old branch.
 */
class StockLocationMigrationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const MIGRATION = 'database/migrations/2026_12_17_000001_place_products_in_their_category_branch_stock.php';

    private const UNLINK = 'database/migrations/2026_12_19_000002_drop_the_category_branch_link.php';

    public function test_every_product_keeps_its_branch_and_legacy_stock_moves_once_into_it(): void
    {
        // Back to the schema #321 ran on: categories still carry a nullable store_id (#328 drops it).
        (require base_path(self::UNLINK))->down();
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [, , $otherBranch] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $branchCategory = $this->oldCategory('Handmade Decor', $branch);
        $warehouseCategory = $this->oldCategory('مرايا', $warehouse);

        $legacy = $this->oldProduct('Legacy Lantern', $branchCategory, 4);
        $soldOut = $this->oldProduct('Sold Out Lantern', $branchCategory, 0);
        $elsewhere = $this->oldProduct('Elsewhere Vase', $branchCategory, 9);
        DB::table('store_stock_balances')->insert(['product_id' => $elsewhere->id, 'store_id' => $onlineStore->id, 'quantity' => 2, 'created_at' => now(), 'updated_at' => now()]);
        $alreadyHere = $this->oldProduct('Shelved Bowl', $branchCategory, 7);
        DB::table('store_stock_balances')->insert(['product_id' => $alreadyHere->id, 'store_id' => $branch->id, 'quantity' => 5, 'created_at' => now(), 'updated_at' => now()]);
        $warehouseLegacy = $this->oldProduct('Warehouse Mirror', $warehouseCategory, 3);
        $loose = $this->oldProduct('Loose Tray', null, 6);
        $catalogWide = $this->oldProduct('Catalog Tray', Category::query()->create(['name' => 'صواني']), 8);
        $products = [$legacy, $soldOut, $elsewhere, $alreadyHere, $warehouseLegacy, $loose, $catalogWide];

        $before = $this->stockTotals($products);
        $availabilityBefore = $this->onlineAvailability($products);

        $this->runMigration();
        $this->runMigration();

        // Nothing is counted twice: legacy amount plus every balance row is unchanged.
        $this->assertSame($before, $this->stockTotals($products));
        $this->assertSame(0, (int) $legacy->fresh()->amount);
        $this->assertSame(4, $this->balance($legacy, $branch));
        $this->assertSame(0, $this->balance($soldOut, $branch));
        $this->assertSame(0, $this->balance($elsewhere, $branch));
        $this->assertSame(9, (int) $elsewhere->fresh()->amount);
        $this->assertSame(5, $this->balance($alreadyHere, $branch));
        $this->assertSame(3, $this->balance($warehouseLegacy, $warehouse));
        $this->assertSame(0, StoreStockBalance::query()->whereIn('product_id', [$loose->id, $catalogWide->id])->count());
        $this->assertNull($this->balanceRow($legacy, $otherBranch));

        // Migrated legacy products keep their online availability; warehouse
        // ones wait for an allowance, which the migration never grants.
        $availabilityAfter = $this->onlineAvailability($products);
        $this->assertSame([4, 3, 0, 6, 8], [$availabilityBefore[$legacy->id], $availabilityBefore[$warehouseLegacy->id], $availabilityBefore[$soldOut->id], $availabilityBefore[$loose->id], $availabilityBefore[$catalogWide->id]]);
        $this->assertSame(4, $availabilityAfter[$legacy->id]);
        $this->assertSame(0, $availabilityAfter[$soldOut->id]);
        $this->assertSame($availabilityBefore[$elsewhere->id], $availabilityAfter[$elsewhere->id]);
        $this->assertSame($availabilityBefore[$alreadyHere->id], $availabilityAfter[$alreadyHere->id]);
        $this->assertSame(6, $availabilityAfter[$loose->id]);
        $this->assertSame(8, $availabilityAfter[$catalogWide->id]);
        $this->assertSame(0, $availabilityAfter[$warehouseLegacy->id]);
        $this->assertDatabaseMissing('online_warehouse_allowances', ['product_id' => $warehouseLegacy->id]);
        $this->assertDatabaseMissing('online_source_preferences', ['store_id' => $warehouse->id, 'enabled' => true]);

        // No product leaves its branch: POS still finds every one of them there.
        $this->signInPortal($manager);
        $found = collect($this->getJson('/api/store-manager/pos/products?search=e')->assertOk()->json('data.products'))->pluck('id')->sort()->values()->all();
        $this->assertSame(collect([$legacy->id, $soldOut->id, $elsewhere->id, $alreadyHere->id])->sort()->values()->all(), $found);
    }

    private function runMigration(): void
    {
        (require base_path(self::MIGRATION))->up();
    }

    private function oldCategory(string $name, Store $store): Category
    {
        $id = DB::table('categories')->insertGetId(['name' => $name, 'store_id' => $store->id, 'created_at' => now(), 'updated_at' => now()]);

        return Category::query()->findOrFail($id);
    }

    private function oldProduct(string $name, ?Category $category, int $amount): Product
    {
        return Product::query()->create([
            'category_id' => $category?->id, 'name' => $name, 'old_price' => 50, 'new_price' => 40, 'amount' => $amount, 'status' => 'active',
        ]);
    }

    /**
     * Legacy amount plus every balance row, per product.
     *
     * @param  list<Product>  $products
     */
    private function stockTotals(array $products): array
    {
        return collect($products)->mapWithKeys(fn (Product $product): array => [
            $product->id => (int) $product->fresh()->amount + (int) StoreStockBalance::query()->where('product_id', $product->id)->sum('quantity'),
        ])->all();
    }

    /** @param  list<Product>  $products */
    private function onlineAvailability(array $products): array
    {
        // Customers never receive the stock count (D14), so read the online balance on the server.
        return collect($products)->mapWithKeys(function (Product $product): array {
            $this->postJson('/api/customers/products/details', ['product_id' => $product->id])->assertOk()->assertJsonMissingPath('data.product.amount');

            return [$product->id => app(OnlineInventoryService::class)->customerAvailability([$product->fresh()])[$product->id]];
        })->all();
    }

    private function balance(Product $product, Store $store): int
    {
        return (int) $this->balanceRow($product, $store)?->quantity;
    }

    private function balanceRow(Product $product, Store $store): ?StoreStockBalance
    {
        return StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $store->id)->first();
    }
}

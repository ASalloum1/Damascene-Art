<?php

namespace Tests\Feature\admins;

use App\Models\OnlineWarehouseAllowance;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The grant an admin reads and writes is the quantity offered online now, not a running total. */
class WarehouseOfferedQuantityTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const URL = '/api/admin/warehouse-allowances';

    public function test_a_fully_sold_grant_reads_zero_and_can_be_offered_again_from_the_stock_left(): void
    {
        $product = $this->warehouseProduct(stock: 3, granted: 5, consumed: 5);
        $this->signInPortal($this->createAdmin());

        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.products.0.offered_quantity', 0)
            ->assertJsonPath('data.products.0.available_quantity', 3);

        $this->putJson(self::URL.'/'.$product->id, ['quantity' => 4])->assertUnprocessable();
        $this->putJson(self::URL.'/'.$product->id, ['quantity' => 3])->assertOk()
            ->assertJsonPath('data.allowance.offered_quantity', 3)
            ->assertJsonPath('data.allowance.granted_quantity', 8)
            ->assertJsonPath('data.allowance.remaining_quantity', 3);
        $this->assertDatabaseHas('online_warehouse_allowances', ['product_id' => $product->id, 'granted_quantity' => 8, 'consumed_quantity' => 5]);

        $this->putJson(self::URL.'/'.$product->id, ['quantity' => 0])->assertOk()
            ->assertJsonPath('data.allowance.offered_quantity', 0)
            ->assertJsonPath('data.allowance.granted_quantity', 5);
    }

    public function test_reserved_stock_cannot_be_offered(): void
    {
        $product = $this->warehouseProduct(stock: 10, granted: 6, consumed: 0, reserved: 8);
        $this->signInPortal($this->createAdmin());

        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.products.0.offered_quantity', 2)
            ->assertJsonPath('data.products.0.available_quantity', 2);
        $this->putJson(self::URL, ['grants' => [['product_id' => $product->id, 'quantity' => 3]]])->assertOk()
            ->assertJsonPath('data.results.0.error_code', 'stock')
            ->assertJsonPath('data.results.0.available_quantity', 2);
        $this->putJson(self::URL, ['grants' => [['product_id' => $product->id, 'quantity' => 2]]])->assertOk()
            ->assertJsonPath('data.results.0.saved', true)
            ->assertJsonPath('data.results.0.offered_quantity', 2);
    }

    private function warehouseProduct(int $stock, int $granted, int $consumed, int $reserved = 0): Product
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createProduct($branch, 'Plate', amount: 1);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => $stock, 'reserved_quantity' => $reserved]);
        OnlineWarehouseAllowance::query()->create(['product_id' => $product->id, 'granted_quantity' => $granted, 'consumed_quantity' => $consumed]);

        return $product;
    }
}

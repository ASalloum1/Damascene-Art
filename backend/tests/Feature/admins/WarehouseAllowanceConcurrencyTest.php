<?php

namespace Tests\Feature\admins;

use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** A grant must never end above warehouse stock that another writer is reducing at the same time. */
class WarehouseAllowanceConcurrencyTest extends TestCase
{
    use CreatesPortalFixtures;

    public function test_a_batch_cannot_exceed_stock_being_reduced_concurrently(): void
    {
        $database = tempnam(sys_get_temp_dir(), 'allowance-race-');
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => $database]);
        DB::purge('sqlite');
        Artisan::call('migrate', ['--force' => true]);

        [, , $branch] = $this->createStoreManagerWithStore();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createProduct($branch, 'Contended Plate', amount: 1);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 7]);
        $other = $this->createProduct($branch, 'Quiet Bowl', amount: 1);
        StoreStockBalance::query()->create(['product_id' => $other->id, 'store_id' => $warehouse->id, 'quantity' => 3]);
        $this->signInPortal($this->createAdmin());
        $body = ['grants' => [['product_id' => $product->id, 'quantity' => 5]]];

        // A second connection holds the write lock with the stock already lowered to 1.
        $writer = new \PDO('sqlite:'.$database);
        $writer->exec('PRAGMA busy_timeout = 2000');
        $writer->exec('BEGIN IMMEDIATE');
        $writer->exec('UPDATE store_stock_balances SET quantity = 1 WHERE product_id = '.(int) $product->id.' AND store_id = '.(int) $warehouse->id);
        $this->assertFalse($this->putJson('/api/admin/warehouse-allowances', $body)->isSuccessful());
        $writer->exec('COMMIT');

        $this->assertDatabaseMissing('online_warehouse_allowances', ['product_id' => $product->id]);
        $this->putJson('/api/admin/warehouse-allowances', ['grants' => [
            ['product_id' => $product->id, 'quantity' => 5],
            ['product_id' => $other->id, 'quantity' => 3],
        ]])->assertOk()
            ->assertJsonPath('data.results.0.error_code', 'stock')
            ->assertJsonPath('data.results.0.warehouse_quantity', 1)
            ->assertJsonPath('data.results.1.saved', true);
        $this->assertDatabaseMissing('online_warehouse_allowances', ['product_id' => $product->id]);
    }
}

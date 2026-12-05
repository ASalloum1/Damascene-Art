<?php

namespace Tests\Feature\admins;

use App\Models\OnlineWarehouseAllowance;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class WarehouseAllowanceBatchTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const URL = '/api/admin/warehouse-allowances';

    public function test_admin_sets_several_grants_at_once(): void
    {
        [$plate, $bowl] = $this->stockedProducts();
        $this->signInPortal($this->createAdmin());

        $this->putJson(self::URL, ['grants' => [
            ['product_id' => $bowl->id, 'quantity' => 3],
            ['product_id' => $plate->id, 'quantity' => 7],
        ]])->assertOk()
            ->assertJsonPath('data.results.0', ['product_id' => $bowl->id, 'saved' => true, 'warehouse_quantity' => 4, 'available_quantity' => 4, 'granted_quantity' => 3, 'remaining_quantity' => 3, 'offered_quantity' => 3])
            ->assertJsonPath('data.results.1.saved', true);

        $this->assertDatabaseHas('online_warehouse_allowances', ['product_id' => $plate->id, 'granted_quantity' => 7]);
        $this->assertDatabaseHas('online_warehouse_allowances', ['product_id' => $bowl->id, 'granted_quantity' => 3]);
    }

    public function test_a_mixed_batch_saves_the_valid_rows_and_reports_the_others(): void
    {
        [$plate, $bowl, $lamp] = $this->stockedProducts();
        OnlineWarehouseAllowance::query()->create(['product_id' => $lamp->id, 'granted_quantity' => 3, 'consumed_quantity' => 2]);
        $this->signInPortal($this->createAdmin());

        $this->putJson(self::URL, ['grants' => [
            ['product_id' => $bowl->id, 'quantity' => 5],
            ['product_id' => $plate->id, 'quantity' => 2],
            ['product_id' => $lamp->id, 'quantity' => 1],
            ['product_id' => 999999, 'quantity' => 1],
        ]])->assertOk()
            ->assertJsonPath('data.results.0', ['product_id' => $bowl->id, 'saved' => false, 'warehouse_quantity' => 4, 'available_quantity' => 4, 'error_code' => 'stock', 'error' => 'The grant cannot exceed warehouse stock.'])
            ->assertJsonPath('data.results.1.saved', true)
            // Units already sold from the lamp's grant no longer limit how low the offer can go.
            ->assertJsonPath('data.results.2.offered_quantity', 1)
            ->assertJsonPath('data.results.2.granted_quantity', 3)
            ->assertJsonPath('data.results.3', ['product_id' => 999999, 'saved' => false, 'error_code' => 'missing', 'error' => 'This product no longer exists.']);

        $this->assertDatabaseHas('online_warehouse_allowances', ['product_id' => $plate->id, 'granted_quantity' => 2]);
        $this->assertDatabaseMissing('online_warehouse_allowances', ['product_id' => $bowl->id]);
        $this->assertDatabaseHas('online_warehouse_allowances', ['product_id' => $lamp->id, 'granted_quantity' => 3]);
        $this->assertDatabaseCount('online_warehouse_allowances', 2);
    }

    public function test_malformed_batches_are_rejected(): void
    {
        [$plate] = $this->stockedProducts();
        $this->signInPortal($this->createAdmin());

        $this->putJson(self::URL, ['grants' => []])->assertUnprocessable();
        $this->putJson(self::URL, ['grants' => [['product_id' => $plate->id, 'quantity' => -1]]])->assertUnprocessable();
        $this->putJson(self::URL, ['grants' => [['product_id' => $plate->id, 'quantity' => 1.5]]])->assertUnprocessable();
        $this->putJson(self::URL, ['grants' => [
            ['product_id' => $plate->id, 'quantity' => 1],
            ['product_id' => $plate->id, 'quantity' => 2],
        ]])->assertUnprocessable();
        $this->assertDatabaseCount('online_warehouse_allowances', 0);
    }

    public function test_only_the_admin_may_save_a_batch(): void
    {
        [$plate] = $this->stockedProducts();
        $body = ['grants' => [['product_id' => $plate->id, 'quantity' => 1]]];

        $this->putJson(self::URL, $body)->assertUnauthorized();
        [$branchManager] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $this->signInPortal($branchManager);
        $this->putJson(self::URL, $body)->assertForbidden();
        $onlineManager = User::query()->create(['first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online-batch@example.com', 'password' => 'password123', 'type' => 'online-manager', 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => StoreManager::query()->create(['user_id' => $onlineManager->id, 'status' => 'active'])->id]);
        $this->signInPortal($onlineManager);
        $this->putJson(self::URL, $body)->assertForbidden();

        $this->assertDatabaseCount('online_warehouse_allowances', 0);
    }

    /** @return array{0: Product, 1: Product, 2: Product} warehouse stock 7, 4 and 5 */
    private function stockedProducts(): array
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        return array_map(function (array $row) use ($branch, $warehouse): Product {
            $product = $this->createProduct($branch, $row[0], amount: 1);
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => $row[1]]);

            return $product;
        }, [['Plate', 7], ['Bowl', 4], ['Lamp', 5]]);
    }
}

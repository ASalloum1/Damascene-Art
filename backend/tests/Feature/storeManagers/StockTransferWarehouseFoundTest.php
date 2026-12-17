<?php

namespace Tests\Feature\storeManagers;

use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #243: the admin acts as the warehouse's sender, so it reports found stock on a warehouse
 * transfer in shortage and then approves releasing it.
 */
class StockTransferWarehouseFoundTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_reports_found_stock_on_a_warehouse_shortage_and_then_releases_it(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Branch One');
        $admin = $this->createAdmin();
        $branch = $branchManager->storeManager->store;
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($branch, 'Warehouse Found Lantern', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 4]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $branch->id, 'quantity' => 0]);

        $this->signInPortal($admin);
        $transferId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $warehouse->id,
            'to_store_id' => $branch->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/admin/transfers/'.$transferId.'/ship', ['idempotency_key' => 'warehouse-sent'])->assertOk();

        $this->signInPortal($branchManager);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 1,
            'idempotency_key' => 'branch-counted-one',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'shortage');

        $this->signInPortal($admin);
        $this->postJson('/api/admin/transfers/'.$transferId.'/report-found', [
            'quantity' => 3,
            'idempotency_key' => 'warehouse-found-too-many',
        ])->assertUnprocessable()->assertJsonValidationErrors('quantity');

        $found = ['quantity' => 2, 'idempotency_key' => 'warehouse-found-two'];
        $this->postJson('/api/admin/transfers/'.$transferId.'/report-found', $found)->assertOk()
            ->assertJsonPath('data.transfer.status', 'shortage')
            ->assertJsonPath('data.transfer.found_reported_quantity', 2)
            ->assertJsonPath('data.transfer.receivable_quantity', 0);
        $this->postJson('/api/admin/transfers/'.$transferId.'/report-found', $found)->assertOk()
            ->assertJsonPath('data.transfer.found_reported_quantity', 2);

        $this->postJson('/api/admin/transfers/'.$transferId.'/resolve-found', [
            'quantity' => 2,
            'idempotency_key' => 'warehouse-release-two',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'resolved')
            ->assertJsonPath('data.transfer.found_resolved_quantity', 2);

        $transfer = collect($this->getJson('/api/admin/transfers')->assertOk()->json('data.transfers'))->firstWhere('id', $transferId);
        $this->assertSame(['created', 'shipped', 'receipt', 'found_reported', 'found_released'], array_column($transfer['events'], 'type'));
        $warehouseBalance = StoreStockBalance::query()->where('store_id', $warehouse->id)->where('product_id', $product->id)->firstOrFail();
        $this->assertSame(3, (int) $warehouseBalance->quantity);
        $this->assertSame(0, (int) $warehouseBalance->reserved_quantity);
    }

    public function test_admin_reports_found_stock_only_for_the_warehouse_and_only_on_an_open_shortage(): void
    {
        [$senderManager] = $this->createStoreManagerWithStore('sender@example.com', 'Sender Branch');
        [$receiverManager] = $this->createStoreManagerWithStore('receiver@example.com', 'Receiver Branch');
        $admin = $this->createAdmin();
        $sender = $senderManager->storeManager->store;
        $receiver = $receiverManager->storeManager->store;
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($sender, 'Branch Found Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $sender->id, 'quantity' => 2]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $receiver->id, 'quantity' => 0]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 2]);

        $this->signInPortal($senderManager);
        $branchTransferId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $receiver->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$branchTransferId.'/ship', ['idempotency_key' => 'branch-sent'])->assertOk();
        $this->signInPortal($receiverManager);
        $this->postJson('/api/store-manager/transfers/'.$branchTransferId.'/receipt', [
            'quantity' => 1,
            'idempotency_key' => 'receiver-counted-one',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'shortage');

        // The branch that sent it reports what it found; the admin does not speak for it.
        $this->signInPortal($admin);
        $this->postJson('/api/admin/transfers/'.$branchTransferId.'/report-found', [
            'quantity' => 1,
            'idempotency_key' => 'admin-for-branch',
        ])->assertForbidden();

        $warehouseTransferId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $warehouse->id,
            'to_store_id' => $receiver->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/admin/transfers/'.$warehouseTransferId.'/ship', ['idempotency_key' => 'warehouse-sent'])->assertOk();
        $this->postJson('/api/admin/transfers/'.$warehouseTransferId.'/report-found', [
            'quantity' => 1,
            'idempotency_key' => 'nothing-missing-yet',
        ])->assertStatus(409);
    }
}

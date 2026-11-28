<?php

namespace Tests\Feature\storeManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class StockTransferRoleFlowTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_directed_branch_transfer_waits_for_the_actual_sender(): void
    {
        [$sender] = $this->createStoreManagerWithStore('sender@example.com', 'Sender Branch');
        [$receiver] = $this->createStoreManagerWithStore('receiver@example.com', 'Receiver Branch');
        $admin = $this->createAdmin();
        $source = $sender->storeManager->store;
        $destination = $receiver->storeManager->store;
        $product = $this->createProduct($source, 'Directed Transfer Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $source->id, 'quantity' => 5]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $destination->id, 'quantity' => 1]);

        $this->authenticateWithToken($admin);
        $transferId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $source->id,
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->assertJsonPath('data.transfer.status', 'awaiting_sender')
            ->json('data.transfer.id');
        $this->postJson('/api/admin/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'admin-cannot-send-branch',
        ])->assertForbidden();

        $this->authenticateWithToken($sender);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'branch-sent-directed-transfer',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'in_transit');

        $this->authenticateWithToken($receiver);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'receiver-counted-directed-transfer',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'received');

        $this->authenticateWithToken($sender);
        $senderData = $this->getJson('/api/store-manager/transfers')->assertOk()->json('data');
        $this->assertCount(1, $senderData['transfers']);
        $this->assertSame(3, $senderData['balances'][0]['quantity']);

        $this->authenticateWithToken($this->createStoreManagerWithStore('outsider@example.com', 'Other Branch')[0]);
        $outsiderData = $this->getJson('/api/store-manager/transfers')->assertOk()->json('data');
        $this->assertSame([], $outsiderData['transfers']);
        $this->assertSame([], $outsiderData['balances']);
    }

    public function test_online_manager_transfers_only_from_its_assigned_online_stock(): void
    {
        $onlineManager = $this->createOnlineManager();
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Receiving Branch');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $branch = $branchManager->storeManager->store;
        $product = $this->createProduct($branch, 'Online Transfer Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $onlineStore->id, 'quantity' => 3]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $branch->id, 'quantity' => 0]);

        $this->authenticateWithToken($onlineManager);
        $transferId = $this->postJson('/api/online-manager/transfers', [
            'to_store_id' => $branch->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/online-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'online-sent-to-branch',
        ])->assertOk();

        $this->authenticateWithToken($branchManager);
        $branchInbox = $this->getJson('/api/store-manager/transfers')->assertOk()->json('data.notifications');
        $this->assertStringStartsWith('تحويل وارد ', $branchInbox[0]['title']);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'branch-received-from-online',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'received');

        $this->authenticateWithToken($onlineManager);
        $onlineData = $this->getJson('/api/online-manager/transfers')->assertOk()->json('data');
        $this->assertSame(1, $onlineData['balances'][0]['quantity']);
        $this->assertSame(1, $onlineData['balances'][0]['available_quantity']);

        $this->authenticateWithToken($branchManager);
        $inboundToOnline = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $onlineStore->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$inboundToOnline.'/ship', [
            'idempotency_key' => 'branch-sent-to-online',
        ])->assertOk();

        $this->authenticateWithToken($onlineManager);
        $onlineInbox = $this->getJson('/api/online-manager/transfers')->assertOk()->json('data');
        $this->assertStringStartsWith('تحويل وارد ', $onlineInbox['notifications'][0]['title']);
        $this->assertSame($inboundToOnline, $onlineInbox['transfers'][0]['id']);
    }

    public function test_admin_confirms_only_the_warehouse_side_of_a_transfer(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Branch One');
        $admin = $this->createAdmin();
        $branch = $branchManager->storeManager->store;
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createProduct($branch, 'Warehouse Transfer Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 4]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $branch->id, 'quantity' => 2]);

        $this->authenticateWithToken($admin);
        $outboundId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $warehouse->id,
            'to_store_id' => $branch->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/admin/transfers/'.$outboundId.'/ship', [
            'idempotency_key' => 'warehouse-sent',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'in_transit');

        $this->authenticateWithToken($branchManager);
        $this->postJson('/api/store-manager/transfers/'.$outboundId.'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'branch-received-warehouse',
        ])->assertOk();

        $this->authenticateWithToken($admin);
        $inboundId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $branch->id,
            'to_store_id' => $warehouse->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ])->assertCreated()->json('data.transfer.id');

        $this->authenticateWithToken($branchManager);
        $this->postJson('/api/store-manager/transfers/'.$inboundId.'/ship', [
            'idempotency_key' => 'branch-sent-to-warehouse',
        ])->assertOk();

        $this->authenticateWithToken($admin);
        $this->postJson('/api/admin/transfers/'.$inboundId.'/receipt', [
            'quantity' => 1,
            'idempotency_key' => 'admin-received-warehouse',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'received');
        $balances = collect($this->getJson('/api/admin/transfers')->assertOk()->json('data.balances'));
        $warehouseBalance = $balances->firstWhere('store_id', $warehouse->id);
        $branchBalance = $balances->firstWhere('store_id', $branch->id);
        $this->assertSame(3, $warehouseBalance['quantity']);
        $this->assertSame(3, $branchBalance['quantity']);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);

        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

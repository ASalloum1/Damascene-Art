<?php

namespace Tests\Feature\storeManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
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
        $product = $this->createLegacyProduct($source, 'Directed Transfer Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $source->id, 'quantity' => 5]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $destination->id, 'quantity' => 1]);

        $this->signInPortal($admin);
        $this->getJson('/api/admin/transfers')->assertOk()->assertJsonMissingPath('data.notifications')
            ->assertJsonPath('data.products.0.name', 'Directed Transfer Bowl')
            ->assertJsonPath('data.products.0.total_quantity', 6);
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

        $this->signInPortal($sender);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'branch-sent-directed-transfer',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'in_transit');

        $this->signInPortal($receiver);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'receiver-counted-directed-transfer',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'received');

        $this->signInPortal($sender);
        $senderData = $this->getJson('/api/store-manager/transfers')->assertOk()->json('data');
        $this->assertCount(1, $senderData['transfers']);
        // What the other places hold together is the admin's alone.
        $this->assertArrayNotHasKey('total_quantity', $senderData['products'][0]);
        $this->assertSame(3, $senderData['balances'][0]['quantity']);

        $this->signInPortal($this->createStoreManagerWithStore('outsider@example.com', 'Other Branch')[0]);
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
        $product = $this->createLegacyProduct($branch, 'Online Transfer Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $onlineStore->id, 'quantity' => 3]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $branch->id, 'quantity' => 0]);

        $this->signInPortal($onlineManager);
        $transferId = $this->postJson('/api/online-manager/transfers', [
            'to_store_id' => $branch->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/online-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'online-sent-to-branch',
        ])->assertOk();

        $this->signInPortal($branchManager);
        $this->getJson('/api/store-manager/transfers')->assertOk()->assertJsonMissingPath('data.notifications');
        $branchInbox = collect($this->getJson('/api/store-manager/notifications')->assertOk()->json('data.notifications'));
        $branchNotice = $branchInbox->firstWhere('type', 'transfer');
        $this->assertStringStartsWith('تحويل وارد ', $branchNotice['title']);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'branch-received-from-online',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'received');

        $this->signInPortal($onlineManager);
        $onlineData = $this->getJson('/api/online-manager/transfers')->assertOk()->json('data');
        $this->assertSame(1, $onlineData['balances'][0]['quantity']);
        $this->assertSame(1, $onlineData['balances'][0]['available_quantity']);

        $this->signInPortal($branchManager);
        $inboundToOnline = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $onlineStore->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$inboundToOnline.'/ship', [
            'idempotency_key' => 'branch-sent-to-online',
        ])->assertOk();

        $this->signInPortal($onlineManager);
        $onlineInbox = $this->getJson('/api/online-manager/transfers')->assertOk()->json('data');
        $this->assertArrayNotHasKey('notifications', $onlineInbox);
        $bell = collect($this->getJson('/api/online-manager/notifications')->assertOk()->json('data.notifications'));
        $incoming = $bell->firstWhere('type', 'transfer');
        $this->assertStringStartsWith('تحويل وارد ', $incoming['title']);
        $this->assertFalse($bell->contains('id', $branchNotice['id']));
        $this->postJson('/api/online-manager/notifications/'.$branchNotice['id'].'/read')->assertNotFound();
        $this->postJson('/api/online-manager/notifications/'.$incoming['id'].'/read')->assertOk()
            ->assertJsonPath('data.notification.read', true);
        // Exercise the same location-scoped notice through the bulk action too.
        SystemNotification::findOrFail($incoming['id'])->update(['is_read' => false]);
        $this->postJson('/api/online-manager/notifications/read-all')->assertOk();
        $this->assertDatabaseMissing('system_notifications', ['store_id' => $onlineStore->id, 'type' => 'transfer', 'is_read' => false]);
        $this->assertDatabaseHas('system_notifications', ['id' => $branchNotice['id'], 'is_read' => false]);
        $this->assertSame($inboundToOnline, $onlineInbox['transfers'][0]['id']);
    }

    public function test_admin_confirms_only_the_warehouse_side_of_a_transfer(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Branch One');
        $admin = $this->createAdmin();
        $branch = $branchManager->storeManager->store;
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($branch, 'Warehouse Transfer Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 4]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $branch->id, 'quantity' => 2]);

        $this->signInPortal($admin);
        $outboundId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $warehouse->id,
            'to_store_id' => $branch->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/admin/transfers/'.$outboundId.'/ship', [
            'idempotency_key' => 'warehouse-sent',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'in_transit');

        $this->signInPortal($branchManager);
        $this->postJson('/api/store-manager/transfers/'.$outboundId.'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'branch-received-warehouse',
        ])->assertOk();

        $this->signInPortal($admin);
        $inboundId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $branch->id,
            'to_store_id' => $warehouse->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ])->assertCreated()->json('data.transfer.id');

        $this->signInPortal($branchManager);
        $this->postJson('/api/store-manager/transfers/'.$inboundId.'/ship', [
            'idempotency_key' => 'branch-sent-to-warehouse',
        ])->assertOk();

        $this->signInPortal($admin);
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

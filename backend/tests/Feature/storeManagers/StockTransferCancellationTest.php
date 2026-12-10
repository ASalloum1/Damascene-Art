<?php

namespace Tests\Feature\storeManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #243: a transfer still awaiting its sender can be cancelled. The admin cancels any such
 * transfer except a restock allocation; a location manager cancels only the transfers its own
 * location created. Nothing is reserved before shipment, so cancelling frees the planning
 * capacity and stops the transfer from blocking the product's deletion.
 */
class StockTransferCancellationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_cancels_a_transfer_awaiting_its_branch_sender_and_frees_its_stock_and_product(): void
    {
        [$senderManager] = $this->createStoreManagerWithStore('sender@example.com', 'Sender Branch');
        [$receiverManager] = $this->createStoreManagerWithStore('receiver@example.com', 'Receiver Branch');
        $admin = $this->createAdmin();
        $sender = $senderManager->storeManager->store;
        $receiver = $receiverManager->storeManager->store;
        $product = $this->createProduct($sender, 'Cancelled Transfer Vase', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $sender->id, 'quantity' => 3]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $receiver->id, 'quantity' => 0]);

        $this->signInPortal($admin);
        $plan = [
            'from_store_id' => $sender->id,
            'to_store_id' => $receiver->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ];
        $transferId = $this->postJson('/api/admin/transfers', $plan)->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/admin/transfers', [...$plan, 'quantity' => 1])->assertUnprocessable();
        $this->deleteJson('/api/admin/products/'.$product->id)->assertUnprocessable();

        $cancel = ['idempotency_key' => 'admin-cancel-once'];
        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', $cancel)->assertOk()
            ->assertJsonPath('data.transfer.status', 'cancelled')
            ->assertJsonPath('data.transfer.outstanding_quantity', 0)
            ->assertJsonPath('data.transfer.receivable_quantity', 0)
            ->assertJsonPath('data.transfer.events.1.type', 'cancelled');
        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', $cancel)->assertOk()
            ->assertJsonCount(2, 'data.transfer.events');

        $balance = StoreStockBalance::query()->where('store_id', $sender->id)->where('product_id', $product->id)->firstOrFail();
        $this->assertSame([3, 0], [(int) $balance->quantity, (int) $balance->reserved_quantity]);

        $reference = 'TR-'.str_pad((string) $transferId, 4, '0', STR_PAD_LEFT);
        foreach ([$senderManager, $receiverManager] as $manager) {
            $this->signInPortal($manager);
            $notice = collect($this->getJson('/api/store-manager/notifications')->assertOk()->json('data.notifications'))
                ->first(fn (array $notification): bool => $notification['title'] === 'إلغاء التحويل '.$reference);
            $this->assertNotNull($notice);
        }

        // The cancelled transfer cannot be sent afterwards, and its stock can be planned again.
        $this->signInPortal($senderManager);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', ['idempotency_key' => 'late-ship'])->assertOk()
            ->assertJsonPath('data.transfer.status', 'cancelled');
        $this->signInPortal($admin);
        $againId = $this->postJson('/api/admin/transfers', $plan)->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/admin/transfers/'.$againId.'/cancel', ['idempotency_key' => 'admin-cancel-again'])->assertOk();
        $this->deleteJson('/api/admin/products/'.$product->id)->assertOk();
    }

    public function test_a_transfer_that_left_its_sender_cannot_be_cancelled(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Branch One');
        $admin = $this->createAdmin();
        $branch = $branchManager->storeManager->store;
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createProduct($branch, 'Shipped Lantern', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 2]);

        $this->signInPortal($admin);
        $transferId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $warehouse->id,
            'to_store_id' => $branch->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/admin/transfers/'.$transferId.'/ship', ['idempotency_key' => 'warehouse-sent'])->assertOk();

        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', ['idempotency_key' => 'too-late'])
            ->assertStatus(409)
            ->assertJsonPath('error_code', 'transfer.not_cancellable');
        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', [])->assertUnprocessable()->assertJsonValidationErrors('idempotency_key');
        $this->postJson('/api/admin/transfers/999999/cancel', ['idempotency_key' => 'missing'])->assertNotFound();

        $transfer = collect($this->getJson('/api/admin/transfers')->assertOk()->json('data.transfers'))->firstWhere('id', $transferId);
        $this->assertSame('in_transit', $transfer['status']);
        $balance = StoreStockBalance::query()->where('store_id', $warehouse->id)->where('product_id', $product->id)->firstOrFail();
        $this->assertSame(2, (int) $balance->reserved_quantity);
    }

    public function test_only_the_sending_location_cancels_its_own_transfer_and_never_one_the_admin_directed(): void
    {
        [$senderManager] = $this->createStoreManagerWithStore('sender@example.com', 'Sender Branch');
        [$receiverManager] = $this->createStoreManagerWithStore('receiver@example.com', 'Receiver Branch');
        $admin = $this->createAdmin();
        $sender = $senderManager->storeManager->store;
        $receiver = $receiverManager->storeManager->store;
        $product = $this->createProduct($sender, 'Branch Plan Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $sender->id, 'quantity' => 4]);

        $this->signInPortal($senderManager);
        $ownId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $receiver->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ])->assertCreated()
            ->assertJsonPath('data.transfer.created_by_admin', false)
            ->json('data.transfer.id');

        $this->signInPortal($receiverManager);
        $this->postJson('/api/store-manager/transfers/'.$ownId.'/cancel', ['idempotency_key' => 'receiver-cancel'])->assertForbidden();

        $this->signInPortal($senderManager);
        $this->postJson('/api/store-manager/transfers/'.$ownId.'/cancel', ['idempotency_key' => 'sender-cancel'])->assertOk()
            ->assertJsonPath('data.transfer.status', 'cancelled');

        $this->signInPortal($admin);
        $directedId = $this->postJson('/api/admin/transfers', [
            'from_store_id' => $sender->id,
            'to_store_id' => $receiver->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ])->assertCreated()
            ->assertJsonPath('data.transfer.created_by_admin', true)
            ->json('data.transfer.id');

        $this->signInPortal($senderManager);
        $this->postJson('/api/store-manager/transfers/'.$directedId.'/cancel', ['idempotency_key' => 'sender-cancel-directed'])->assertForbidden();
        $this->signInPortal($admin);
        $this->postJson('/api/admin/transfers/'.$directedId.'/cancel', ['idempotency_key' => 'admin-cancel-directed'])->assertOk()
            ->assertJsonPath('data.transfer.status', 'cancelled');
    }

    public function test_the_online_manager_cancels_a_transfer_it_created(): void
    {
        $onlineManager = $this->createOnlineManager();
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Receiving Branch');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createProduct($branchManager->storeManager->store, 'Online Plan Bowl', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $onlineStore->id, 'quantity' => 2]);

        $this->signInPortal($onlineManager);
        $transferId = $this->postJson('/api/online-manager/transfers', [
            'to_store_id' => $branchManager->storeManager->store->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/online-manager/transfers/'.$transferId.'/cancel', ['idempotency_key' => 'online-cancel'])->assertOk()
            ->assertJsonPath('data.transfer.status', 'cancelled');
    }

    public function test_a_transfer_allocated_to_a_restock_request_is_not_cancelled(): void
    {
        [$requester] = $this->createStoreManagerWithStore('requester@example.com', 'Requester Branch');
        [$sourceManager] = $this->createStoreManagerWithStore('source@example.com', 'Source Branch');
        $admin = $this->createAdmin();
        $source = $sourceManager->storeManager->store;
        $product = $this->createProduct($requester->storeManager->store, 'Allocated Plate', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $source->id, 'quantity' => 5]);

        $this->signInPortal($requester);
        $lineId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertCreated()->json('data.request.lines.0.id');

        $this->signInPortal($admin);
        $transferId = $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $source->id,
            'quantity' => 2,
            'idempotency_key' => 'allocate-two',
        ])->assertCreated()->json('data.allocation.transfer.id');

        $transfer = collect($this->getJson('/api/admin/transfers')->assertOk()->json('data.transfers'))->firstWhere('id', $transferId);
        $this->assertTrue($transfer['restock_allocated']);
        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', ['idempotency_key' => 'admin-cancel-allocated'])
            ->assertStatus(409)
            ->assertJsonPath('error_code', 'transfer.restock_allocated');
        $this->assertSame('awaiting_sender', collect($this->getJson('/api/admin/transfers')->json('data.transfers'))->firstWhere('id', $transferId)['status']);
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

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
 * transfer, a restock allocation included (16.7); a location manager cancels only the transfers
 * its own location created. Nothing is reserved before shipment, so cancelling frees the planning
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
        $product = $this->createLegacyProduct($sender, 'Cancelled Transfer Vase', amount: 0);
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
        $product = $this->createLegacyProduct($branch, 'Shipped Lantern', amount: 0);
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
        $product = $this->createLegacyProduct($sender, 'Branch Plan Bowl', amount: 0);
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
        $product = $this->createLegacyProduct($branchManager->storeManager->store, 'Online Plan Bowl', amount: 0);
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

    /**
     * 16.7: the admin cancels a transfer it allocated to a restock line. The line reopens with the
     * quantity that will not arrive, can be filled again from another source, and the cancelled
     * transfer no longer blocks deleting the product. The sending branch still cannot cancel it (16.8).
     */
    public function test_admin_cancels_a_restock_transfer_and_the_line_reopens_with_what_will_not_arrive(): void
    {
        [$requester] = $this->createStoreManagerWithStore('requester@example.com', 'Requester Branch');
        [$sourceManager] = $this->createStoreManagerWithStore('source@example.com', 'Source Branch');
        [$otherManager] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $admin = $this->createAdmin();
        $product = $this->createLegacyProduct($requester->storeManager->store, 'Allocated Plate', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $sourceManager->storeManager->store->id, 'quantity' => 5]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $otherManager->storeManager->store->id, 'quantity' => 5]);

        $lineId = $this->restockLine($requester, $product->id, 2);
        $this->signInPortal($admin);
        $transferId = $this->allocate($lineId, $sourceManager->storeManager->store->id, 2, 'allocate-two');

        $transfer = collect($this->getJson('/api/admin/transfers')->assertOk()->json('data.transfers'))->firstWhere('id', $transferId);
        $this->assertTrue($transfer['restock_allocated']);

        // 16.8: the sending branch and the requester cannot cancel the transfer the admin directed.
        foreach ([$sourceManager, $requester] as $manager) {
            $this->signInPortal($manager);
            $this->postJson('/api/store-manager/transfers/'.$transferId.'/cancel', ['idempotency_key' => 'branch-cancel-allocated'])->assertForbidden();
        }

        $this->signInPortal($admin);
        $cancel = ['idempotency_key' => 'admin-cancel-allocated'];
        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', $cancel)->assertOk()
            ->assertJsonPath('data.transfer.status', 'cancelled')
            ->assertJsonPath('data.transfer.restock_allocated', true);
        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', $cancel)->assertOk()
            ->assertJsonCount(2, 'data.transfer.events');

        $line = $this->restockLineState($requester);
        $this->assertSame(
            ['pending', 0, 0, 0, 2],
            [$line['status'], $line['transferred_quantity'], $line['received_quantity'], $line['outstanding_quantity'], $line['remaining_quantity']],
        );
        $this->assertSame(['transfer_created', 'transfer_cancelled'], collect($line['events'])->pluck('action')->all());
        $this->assertSame('cancelled', $line['allocations'][0]['transfer']['status']);

        // The replayed cancel recorded nothing twice; the line can be filled from another source.
        $this->signInPortal($admin);
        $againId = $this->allocate($lineId, $otherManager->storeManager->store->id, 2, 'allocate-again');
        $this->assertNotSame($transferId, $againId);
        $line = $this->restockLineState($requester);
        $this->assertSame(['partially_fulfilled', 2, 0], [$line['status'], $line['transferred_quantity'], $line['remaining_quantity']]);
        $this->assertSame(['transfer_created', 'transfer_cancelled', 'transfer_created'], collect($line['events'])->pluck('action')->all());
    }

    public function test_a_cancelled_restock_transfer_no_longer_blocks_deleting_its_product(): void
    {
        [$requester] = $this->createStoreManagerWithStore('requester@example.com', 'Requester Branch');
        [$sourceManager] = $this->createStoreManagerWithStore('source@example.com', 'Source Branch');
        $admin = $this->createAdmin();
        $product = $this->createLegacyProduct($requester->storeManager->store, 'Deletable Plate', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $sourceManager->storeManager->store->id, 'quantity' => 5]);

        $lineId = $this->restockLine($requester, $product->id, 2);
        $this->signInPortal($admin);
        $transferId = $this->allocate($lineId, $sourceManager->storeManager->store->id, 2, 'allocate-before-delete');
        $this->deleteJson('/api/admin/products/'.$product->id)->assertUnprocessable();

        $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', ['idempotency_key' => 'cancel-before-delete'])->assertOk();
        $this->deleteJson('/api/admin/products/'.$product->id)->assertOk();
        $this->assertDatabaseMissing('products', ['id' => $product->id]);
    }

    /**
     * Each line state a cancelled allocation can meet: the line ends open with what will not
     * arrive, and a line that already has what it asked for stays fulfilled.
     */
    public function test_a_cancelled_allocation_reopens_its_line_from_each_state_with_an_unmet_remainder(): void
    {
        [$requester] = $this->createStoreManagerWithStore('requester@example.com', 'Requester Branch');
        [$sourceManager] = $this->createStoreManagerWithStore('source@example.com', 'Source Branch');
        $admin = $this->createAdmin();
        $source = $sourceManager->storeManager->store->id;
        $state = function (int $lineId) use ($requester, $admin): array {
            $line = collect($this->getRestockLines($requester))->firstWhere('id', $lineId);
            $this->signInPortal($admin);

            return [$line['status'], $line['transferred_quantity'], $line['remaining_quantity'], $line['closed_quantity']];
        };
        $cancel = function (int $transferId) use ($admin): void {
            $this->signInPortal($admin);
            $this->postJson('/api/admin/transfers/'.$transferId.'/cancel', ['idempotency_key' => 'cancel-'.$transferId])->assertOk();
        };
        $product = fn (string $name) => tap($this->createLegacyProduct($requester->storeManager->store, $name, amount: 0), function ($product) use ($source): void {
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $source, 'quantity' => 10]);
        });

        // Partially fulfilled by two transfers: one is cancelled, the other still counts.
        $lineId = $this->restockLine($requester, $product('Two Transfers')->id, 5);
        $this->signInPortal($admin);
        $first = $this->allocate($lineId, $source, 2, 'two-first');
        $this->allocate($lineId, $source, 2, 'two-second');
        $cancel($first);
        $this->assertSame(['partially_fulfilled', 2, 3, null], $state($lineId));

        // Awaiting purchase stays awaiting purchase; reopening it then finds no live transfer.
        $lineId = $this->restockLine($requester, $product('Awaiting Purchase')->id, 4);
        $this->signInPortal($admin);
        $only = $this->allocate($lineId, $source, 2, 'purchase-only');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/awaiting-purchase', ['idempotency_key' => 'purchase-wait'])->assertCreated();
        $cancel($only);
        $this->assertSame(['awaiting_purchase', 0, 4, null], $state($lineId));
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/reopen', ['idempotency_key' => 'purchase-reopen'])
            ->assertCreated()->assertJsonPath('data.line.status', 'pending');

        // A manager-estimate line completed while its only transfer still waited reopens.
        $lineId = $this->restockLine($requester, $product('Estimate')->id, null);
        $this->signInPortal($admin);
        $estimate = $this->allocate($lineId, $source, 2, 'estimate-only');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/complete', ['idempotency_key' => 'estimate-done'])
            ->assertCreated()->assertJsonPath('data.line.status', 'fulfilled');
        $cancel($estimate);
        $this->assertSame(['pending', 0, null, null], $state($lineId));

        // Fulfilled by a received transfer: cancelling the extra one still waiting changes nothing.
        $lineId = $this->restockLine($requester, $product('Received In Full')->id, 2);
        $this->signInPortal($admin);
        $received = $this->allocate($lineId, $source, 2, 'full-received');
        $extra = $this->allocate($lineId, $source, 1, 'full-extra');
        $this->signInPortal($sourceManager);
        $this->postJson('/api/store-manager/transfers/'.$received.'/ship', ['idempotency_key' => 'full-ship'])->assertOk();
        $this->signInPortal($requester);
        $this->postJson('/api/store-manager/transfers/'.$received.'/receipt', ['quantity' => 2, 'idempotency_key' => 'full-receipt'])->assertOk();
        $this->assertSame('fulfilled', collect($this->getRestockLines($requester))->firstWhere('id', $lineId)['status']);
        $cancel($extra);
        $this->assertSame(['fulfilled', 2, 0, null], $state($lineId));

        // Closed with an unmet remainder while a transfer waited: the line reopens for the whole gap.
        $lineId = $this->restockLine($requester, $product('Closed Remainder')->id, 5);
        $this->signInPortal($admin);
        $closing = $this->allocate($lineId, $source, 2, 'closed-transfer');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/close', ['reason' => 'No more stock.', 'idempotency_key' => 'closed-remainder'])
            ->assertCreated()->assertJsonPath('data.line.closed_quantity', 3);
        $cancel($closing);
        $this->assertSame(['pending', 0, 5, null], $state($lineId));
        $this->assertNull(collect($this->getRestockLines($requester))->firstWhere('id', $lineId)['close_reason']);
    }

    private function restockLine(User $requester, int $productId, ?int $quantity): int
    {
        $this->signInPortal($requester);
        $item = ['product_id' => $productId];
        if ($quantity !== null) {
            $item['quantity'] = $quantity;
        }

        return (int) $this->postJson('/api/store-manager/product-requests', ['type' => 'restock', 'items' => [$item]])
            ->assertCreated()
            ->json('data.request.lines.0.id');
    }

    private function allocate(int $lineId, int $sourceId, int $quantity, string $key): int
    {
        return (int) $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $sourceId,
            'quantity' => $quantity,
            'idempotency_key' => $key,
        ])->assertCreated()->json('data.allocation.transfer.id');
    }

    /** @return array<int, array<string, mixed>> */
    private function getRestockLines(User $requester): array
    {
        $this->signInPortal($requester);

        return collect($this->getJson('/api/store-manager/product-requests')->assertOk()->json('data.requests'))
            ->flatMap(fn (array $request): array => $request['lines'] ?? [])
            ->all();
    }

    /** @return array<string, mixed> */
    private function restockLineState(User $requester): array
    {
        return $this->getRestockLines($requester)[0];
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

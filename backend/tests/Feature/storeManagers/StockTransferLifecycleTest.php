<?php

namespace Tests\Feature\storeManagers;

use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class StockTransferLifecycleTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_partial_receipt_moves_only_counted_stock_and_retries_do_not_repeat_it(): void
    {
        [$sender] = $this->createStoreManagerWithStore('sender@example.com', 'Sender Branch');
        [$receiver] = $this->createStoreManagerWithStore('receiver@example.com', 'Receiver Branch');
        $source = $sender->storeManager->store;
        $destination = $receiver->storeManager->store;
        $product = $this->createProduct($source, 'Transfer Box', amount: 0);

        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $source->id,
            'quantity' => 5,
        ]);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $destination->id,
            'quantity' => 1,
        ]);

        $this->authenticateWithToken($sender);

        $transferId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()
            ->assertJsonPath('data.transfer.status', 'awaiting_sender')
            ->json('data.transfer.id');

        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'ship-transfer-once',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'in_transit');

        $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 4,
        ])->assertUnprocessable();

        $this->getJson('/api/store-manager/transfers')
            ->assertOk()
            ->assertJsonPath('data.balances.0.quantity', 5)
            ->assertJsonPath('data.balances.0.reserved_quantity', 2)
            ->assertJsonPath('data.balances.0.available_quantity', 3);

        $receipt = [
            'quantity' => 1,
            'idempotency_key' => 'first-count',
        ];

        $this->authenticateWithToken($receiver);

        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', $receipt)
            ->assertOk()
            ->assertJsonPath('data.transfer.status', 'shortage')
            ->assertJsonPath('data.transfer.received_quantity', 1)
            ->assertJsonPath('data.transfer.outstanding_quantity', 1);

        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', $receipt)
            ->assertOk()
            ->assertJsonPath('data.transfer.received_quantity', 1);

        $receiverInventory = $this->getJson('/api/store-manager/transfers')
            ->assertOk()
            ->assertJsonPath('data.balances.0.quantity', 2)
            ->assertJsonPath('data.balances.0.reserved_quantity', 0)
            ->assertJsonPath('data.balances.0.available_quantity', 2);
        $events = collect($receiverInventory->json('data.transfers.0.events'));
        $this->assertCount(3, $events);
        $this->assertSame(1, $events->where('type', 'receipt')->count());
        $this->assertSame(1, $events->firstWhere('type', 'receipt')['quantity']);

        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 1,
            'idempotency_key' => 'later-count',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'received')
            ->assertJsonPath('data.transfer.received_quantity', 2)
            ->assertJsonPath('data.transfer.outstanding_quantity', 0);

        $this->authenticateWithToken($sender);

        $this->getJson('/api/store-manager/transfers')
            ->assertOk()
            ->assertJsonPath('data.balances.0.quantity', 3)
            ->assertJsonPath('data.balances.0.reserved_quantity', 0)
            ->assertJsonPath('data.balances.0.available_quantity', 3)
            ->assertJsonMissingPath('data.balances.1');
    }

    public function test_product_cannot_be_deleted_while_an_open_transfer_depends_on_its_stock(): void
    {
        [$sender] = $this->createStoreManagerWithStore('delete-guard-sender@example.com', 'Delete Guard Sender');
        [, , $destination] = $this->createStoreManagerWithStore('delete-guard-receiver@example.com', 'Delete Guard Receiver');
        $admin = $this->createAdmin();
        $source = $sender->storeManager->store;
        $product = $this->createProduct($source, 'Open Transfer Product', amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $source->id,
            'quantity' => 3,
        ]);

        $this->authenticateWithToken($sender);
        $transferId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'delete-guard-shipped',
        ])->assertOk();

        $this->authenticateWithToken($admin);
        $this->deleteJson('/api/admin/products/'.$product->id)
            ->assertUnprocessable();

        $this->assertDatabaseHas('products', ['id' => $product->id]);
        $this->assertSame(2, $balance->fresh()->reserved_quantity);
        $this->assertDatabaseHas('stock_transfers', ['id' => $transferId, 'product_id' => $product->id]);
    }
}

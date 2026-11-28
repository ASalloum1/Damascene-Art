<?php

namespace Tests\Feature\storeManagers;

use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class StockTransferResolutionTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_sender_reports_found_stock_and_admin_resolves_found_or_lost_units_once(): void
    {
        [$sender] = $this->createStoreManagerWithStore('sender@example.com', 'Sender Branch');
        [$receiver] = $this->createStoreManagerWithStore('receiver@example.com', 'Receiver Branch');
        $admin = $this->createAdmin();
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
        $foundTransferId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$foundTransferId.'/ship', [
            'idempotency_key' => 'found-shipment',
        ])->assertOk();

        $this->authenticateWithToken($receiver);
        $this->postJson('/api/store-manager/transfers/'.$foundTransferId.'/receipt', [
            'quantity' => 1,
            'idempotency_key' => 'found-first-receipt',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'shortage');

        $this->authenticateWithToken($sender);
        $this->postJson('/api/store-manager/transfers/'.$foundTransferId.'/report-found', [
            'quantity' => 1,
            'idempotency_key' => 'sender-found-one',
        ])->assertOk()->assertJsonPath('data.transfer.found_reported_quantity', 1);
        $senderBalances = $this->getJson('/api/store-manager/transfers')->assertOk()->json('data.balances.0');
        $this->assertSame(4, $senderBalances['quantity']);
        $this->assertSame(1, $senderBalances['reserved_quantity']);

        $this->postJson('/api/store-manager/transfers/'.$foundTransferId.'/resolve-found', [
            'quantity' => 1,
            'idempotency_key' => 'admin-release-one',
        ])->assertForbidden();

        $this->authenticateWithToken($admin);
        $this->postJson('/api/admin/transfers/'.$foundTransferId.'/resolve-found', [
            'quantity' => 1,
            'idempotency_key' => 'admin-release-one',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'resolved')
            ->assertJsonPath('data.transfer.found_resolved_quantity', 1);
        $this->postJson('/api/admin/transfers/'.$foundTransferId.'/resolve-found', [
            'quantity' => 1,
            'idempotency_key' => 'admin-release-one',
        ])->assertOk();
        $this->authenticateWithToken($sender);
        $senderBalances = $this->getJson('/api/store-manager/transfers')->assertOk()->json('data.balances.0');
        $this->assertSame(4, $senderBalances['quantity']);
        $this->assertSame(0, $senderBalances['reserved_quantity']);

        $this->authenticateWithToken($admin);
        $adminNotifications = collect($this->getJson('/api/admin/notifications')->assertOk()->json('data.notifications'));
        $transferReference = 'TR-'.str_pad((string) $foundTransferId, 4, '0', STR_PAD_LEFT);
        $adminFollowUp = $adminNotifications->first(fn (array $notification): bool => str_contains($notification['title'], $transferReference));
        $this->assertNotNull($adminFollowUp);
        $this->assertStringContainsString('أُغلقت متابعة التحويل', $adminFollowUp['description']);

        $this->authenticateWithToken($sender);
        $senderNotifications = collect($this->getJson('/api/store-manager/notifications')->assertOk()->json('data.notifications'));
        $senderFollowUp = $senderNotifications->first(fn (array $notification): bool => str_contains($notification['title'], $transferReference));
        $this->assertNotNull($senderFollowUp);
        $this->assertStringContainsString('أُغلقت متابعة التحويل', $senderFollowUp['description']);

        $lostTransferId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$lostTransferId.'/ship', [
            'idempotency_key' => 'lost-shipment',
        ])->assertOk();

        $this->authenticateWithToken($receiver);
        $this->postJson('/api/store-manager/transfers/'.$lostTransferId.'/receipt', [
            'quantity' => 1,
            'idempotency_key' => 'lost-first-receipt',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'shortage');

        $this->authenticateWithToken($admin);
        $lostRequest = [
            'quantity' => 1,
            'reason' => 'Confirmed missing after the branch count.',
            'idempotency_key' => 'admin-recorded-loss',
        ];
        $this->postJson('/api/admin/transfers/'.$lostTransferId.'/resolve-lost', $lostRequest)
            ->assertOk()
            ->assertJsonPath('data.transfer.status', 'resolved')
            ->assertJsonPath('data.transfer.lost_quantity', 1);
        $this->postJson('/api/admin/transfers/'.$lostTransferId.'/resolve-lost', $lostRequest)
            ->assertOk();

        $this->authenticateWithToken($sender);
        $senderBalances = $this->getJson('/api/store-manager/transfers')->assertOk()->json('data.balances.0');
        $this->assertSame(2, $senderBalances['quantity']);
        $this->assertSame(0, $senderBalances['reserved_quantity']);

        $this->authenticateWithToken($admin);
        $lostTransfer = $this->getJson('/api/admin/transfers')->assertOk()
            ->json('data.transfers.0');
        $loss = collect($lostTransfer['events'])->firstWhere('type', 'lost');
        $this->assertSame(1, $loss['quantity']);
        $this->assertSame('Confirmed missing after the branch count.', $loss['reason']);
        $this->assertNotEmpty($loss['actor_name']);
        $this->assertNotEmpty($loss['at']);
    }
}

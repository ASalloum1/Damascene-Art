<?php

namespace Tests\Feature\System;

use App\Models\StoreStockBalance;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyStockLogSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_stock_transfer_daily_log_records_physical_deltas_only_at_counted_receipts(): void
    {
        $admin = $this->createAdmin('daily-log-admin@example.com');
        [$sender, , $source] = $this->createStoreManagerWithStore('daily-log-sender@example.com', 'Sender Branch');
        [$receiver, , $destination] = $this->createStoreManagerWithStore('daily-log-receiver@example.com', 'Receiver Branch');
        $product = $this->createProduct($source, 'Damascene Chest', amount: 0);

        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $source->id,
            'quantity' => 15,
        ]);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $destination->id,
            'quantity' => 2,
        ]);

        // Day 1: Create and ship 10 units. Per ADR 0005, shipment only reserves stock; no physical delta occurs.
        $this->travelTo(CarbonImmutable::parse('2026-11-18 10:00:00', config('app.timezone')));

        $this->signInPortal($sender);
        $transferId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 10,
        ])->assertCreated()->json('data.transfer.id');

        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'daily-log-ship-10',
        ])->assertOk();

        // Day 1 daily stock log must show NO transfer movements for sender, receiver, or admin.
        $this->getJson('/api/store-manager/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        $this->signInPortal($receiver);
        $this->getJson('/api/store-manager/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        $this->signInPortal($admin);
        $this->getJson('/api/admin/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        // Day 2: Receiver counts partial receipt of 4 units.
        $day2ReceiptAt = CarbonImmutable::parse('2026-11-19 11:30:00', config('app.timezone'));
        $this->travelTo($day2ReceiptAt);

        $this->signInPortal($receiver);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 4,
            'idempotency_key' => 'daily-log-receipt-4',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'shortage');

        // Day 1 remains empty.
        $this->signInPortal($admin);
        $this->getJson('/api/admin/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        // Day 2 sender log has -4 at Day 2 timestamp.
        $this->signInPortal($sender);
        $senderDay2 = $this->getJson('/api/store-manager/daily-log?date=2026-11-19')->assertOk();
        $senderDay2
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'transfer_out')
            ->assertJsonPath('data.movements.0.direction', 'out')
            ->assertJsonPath('data.movements.0.quantity_delta', -4)
            ->assertJsonPath('data.movements.0.store_id', $source->id)
            ->assertJsonPath('data.movements.0.occurred_at', $day2ReceiptAt->toIso8601String());

        // Day 2 receiver log has +4 at Day 2 timestamp.
        $this->signInPortal($receiver);
        $receiverDay2 = $this->getJson('/api/store-manager/daily-log?date=2026-11-19')->assertOk();
        $receiverDay2
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'transfer_in')
            ->assertJsonPath('data.movements.0.direction', 'in')
            ->assertJsonPath('data.movements.0.quantity_delta', 4)
            ->assertJsonPath('data.movements.0.store_id', $destination->id)
            ->assertJsonPath('data.movements.0.occurred_at', $day2ReceiptAt->toIso8601String());

        // Day 2 admin log (all locations) has both -4 (sender) and +4 (receiver).
        $this->signInPortal($admin);
        $adminDay2 = $this->getJson('/api/admin/daily-log?date=2026-11-19')->assertOk();
        $adminDay2->assertJsonCount(2, 'data.movements');
        $byStoreDay2 = collect($adminDay2->json('data.movements'))->keyBy('store_id');
        $this->assertSame(-4, $byStoreDay2[$source->id]['quantity_delta']);
        $this->assertSame(4, $byStoreDay2[$destination->id]['quantity_delta']);

        // Day 3: Receiver counts the remaining 6 units, completing the transfer.
        $day3ReceiptAt = CarbonImmutable::parse('2026-11-20 09:15:00', config('app.timezone'));
        $this->travelTo($day3ReceiptAt);

        $this->signInPortal($receiver);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 6,
            'idempotency_key' => 'daily-log-receipt-6',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'received');

        // Day 2 must STILL show only -4 / +4 (not overwritten by completion).
        $this->signInPortal($admin);
        $adminDay2After = $this->getJson('/api/admin/daily-log?date=2026-11-19')->assertOk();
        $adminDay2After->assertJsonCount(2, 'data.movements');
        $byStoreDay2After = collect($adminDay2After->json('data.movements'))->keyBy('store_id');
        $this->assertSame(-4, $byStoreDay2After[$source->id]['quantity_delta']);
        $this->assertSame(4, $byStoreDay2After[$destination->id]['quantity_delta']);

        // Day 3 shows only the remaining -6 / +6 at Day 3 timestamp.
        $adminDay3 = $this->getJson('/api/admin/daily-log?date=2026-11-20')->assertOk();
        $adminDay3->assertJsonCount(2, 'data.movements');
        $byStoreDay3 = collect($adminDay3->json('data.movements'))->keyBy('store_id');
        $this->assertSame(-6, $byStoreDay3[$source->id]['quantity_delta']);
        $this->assertSame(6, $byStoreDay3[$destination->id]['quantity_delta']);
        $this->assertSame($day3ReceiptAt->toIso8601String(), $byStoreDay3[$source->id]['occurred_at']);
        $this->assertSame($day3ReceiptAt->toIso8601String(), $byStoreDay3[$destination->id]['occurred_at']);

        // Admin store filter isolates sender vs destination on Day 3.
        $this->getJson('/api/admin/daily-log?date=2026-11-20&store_id='.$source->id)
            ->assertOk()
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.quantity_delta', -6);
        $this->getJson('/api/admin/daily-log?date=2026-11-20&store_id='.$destination->id)
            ->assertOk()
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.quantity_delta', 6);
    }
}

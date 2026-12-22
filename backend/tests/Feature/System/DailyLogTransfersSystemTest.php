<?php

namespace Tests\Feature\System;

use App\Models\StockTransferEvent;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyLogTransfersSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_online_to_warehouse_counts_follow_the_damascus_midnight_boundary(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:00:00 UTC'));
        $admin = $this->createAdmin();
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $sender = User::factory()->create(['type' => 'online-manager', 'status' => 'active']);
        $profile = StoreManager::create(['user_id' => $sender->id, 'status' => 'active']);
        $online->update(['store_manager_id' => $profile->id]);
        $product = $this->createProduct($online, 'Carved box', amount: 10);
        $this->signInPortal($sender, 'password');
        $transfer = $this->postJson('/api/online-manager/transfers', [
            'to_store_id' => $warehouse->id, 'product_id' => $product->id, 'quantity' => 10,
        ])->assertCreated()->json('data.transfer');
        $id = $transfer['id'];
        $this->postJson("/api/online-manager/transfers/$id/ship", ['idempotency_key' => 'log-online-ship'])->assertOk();
        // A zero-count event is not a physical movement.
        StockTransferEvent::create(['stock_transfer_id' => $id, 'event_type' => 'receipt', 'quantity' => 0]);
        $this->signInPortal($admin);
        foreach (['20:59:59' => 4, '21:00:00' => 6] as $time => $count) {
            $this->travelTo(CarbonImmutable::parse("2026-12-15 $time UTC"));
            $this->postJson("/api/admin/transfers/$id/receipt", [
                'quantity' => $count, 'idempotency_key' => 'log-warehouse-'.$count,
            ])->assertOk();
        }
        $product->update(['name' => 'New box name']);
        foreach (['2026-12-15' => 4, '2026-12-16' => 6] as $date => $count) {
            $this->getJson("/api/admin/daily-log?date=$date&store_id=$warehouse->id")->assertOk()
                ->assertJsonCount(1, 'data.movements')
                ->assertJsonPath('data.movements.0.quantity_delta', $count)
                ->assertJsonPath('data.movements.0.counterparty.system_key', 'online-store')
                ->assertJsonPath('data.movements.0.actor', 'Admin User')
                ->assertJsonPath('data.movements.0.reference', $transfer['reference']);
        }
        $this->signInPortal($sender, 'password');
        foreach (['2026-12-15' => -4, '2026-12-16' => -6] as $date => $delta) {
            $this->getJson("/api/online-manager/daily-log?date=$date&store_id=$warehouse->id")->assertOk()
                ->assertJsonCount(1, 'data.movements')
                ->assertJsonPath('data.movements.0.store_id', $online->id)
                ->assertJsonPath('data.movements.0.quantity_delta', $delta)
                ->assertJsonPath('data.movements.0.counterparty.system_key', 'central-warehouse')
                ->assertJsonPath('data.movements.0.reference', $transfer['reference'])
                ->assertJsonPath('data.movements.0.product_name', 'Carved box');
        }
    }

    public function test_a_warehouse_refill_keeps_both_counts_under_the_original_transfer_on_each_side(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 09:00:00 UTC'));
        $admin = $this->createAdmin();
        [$receiver, , $branch] = $this->createStoreManagerWithStore();
        [$outsider] = $this->createStoreManagerWithStore('other@example.com', 'Coast');
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createProduct($warehouse, 'Inlaid tray', amount: 10);
        $line = $this->signInPortal($receiver)->postJson('/api/store-manager/product-requests', [
            'type' => 'restock', 'items' => [['product_id' => $product->id, 'quantity' => 10]],
        ])->assertCreated()->json('data.request.lines.0.id');
        $id = $this->signInPortal($admin)->postJson("/api/admin/product-requests/restock/$line/allocations", [
            'source_store_id' => $warehouse->id, 'quantity' => 10, 'idempotency_key' => 'log-refill',
        ])->assertCreated()->json('data.allocation.transfer.id');
        $shipment = $this->postJson("/api/admin/transfers/$id/ship", [
            'idempotency_key' => 'log-shipment',
        ])->assertOk()->json('data.transfer');
        $this->getJson('/api/admin/daily-log')->assertOk()->assertJsonPath('data.movements', []);

        $this->signInPortal($receiver);
        foreach (['09:30' => 4, '10:15' => 6] as $time => $count) {
            $this->travelTo(CarbonImmutable::parse("2026-12-15 $time UTC"));
            $this->postJson("/api/store-manager/transfers/$id/receipt", [
                'quantity' => $count, 'idempotency_key' => 'log-receipt-'.$count,
            ])->assertOk();
        }
        $product->update(['name' => 'Renamed after receipt']);
        Storage::fake('public');
        $photo = $this->addProductPhoto($product, 'copper-tray.jpg');

        $this->signInPortal($admin);
        $inventory = fn () => $this->getJson('/api/admin/transfers')->assertOk()->json('data');
        $before = $inventory();
        $all = $this->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonPath('data.entries', [])->assertJsonCount(4, 'data.movements')->json('data.movements');
        $this->assertCount(4, array_unique(array_column($all, 'id')));
        foreach ([$branch, $warehouse] as $site) {
            $incoming = $site === $branch;
            $other = $incoming ? $warehouse : $branch;
            $rows = array_values(array_filter($all, fn ($row) => $row['store_id'] === $site->id));
            $this->assertSame($incoming ? [6, 4] : [-6, -4], array_column($rows, 'quantity_delta'));
            $this->assertSame(['2026-12-15T10:15:00+00:00', '2026-12-15T09:30:00+00:00'], array_column($rows, 'occurred_at'));
            foreach ($rows as $row) {
                $this->assertSame($incoming ? 'transfer_in' : 'transfer_out', $row['type']);
                $this->assertSame($incoming ? 'in' : 'out', $row['direction']);
                $this->assertSame($shipment['reference'], $row['reference']);
                $this->assertSame('Inlaid tray', $row['product_name']);
                $this->assertSame([$photo], $row['image_urls'] ?? null);
                $this->assertSame('Store Manager', $row['actor']);
                $this->assertSame(['name' => $other->name, 'system_key' => $other->system_key], $row['counterparty']);
            }
            $this->getJson('/api/admin/daily-log?store_id='.$site->id)->assertOk()->assertJsonPath('data.movements', $rows);
        }
        $this->signInPortal($receiver)->getJson('/api/store-manager/daily-log?store_id='.$warehouse->id)
            ->assertOk()->assertJsonPath('data.movements', array_values(array_filter($all, fn ($row) => $row['direction'] === 'in')));
        $this->signInPortal($outsider)->getJson('/api/store-manager/daily-log?store_id='.$branch->id)
            ->assertOk()->assertJsonPath('data.movements', [])->assertJsonMissing(['reference' => $shipment['reference']]);
        $this->signInPortal($admin);
        $this->assertSame($before, $inventory());
    }
}

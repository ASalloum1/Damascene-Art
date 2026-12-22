<?php

namespace Tests\Feature\System;

use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyLogIntakeSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_direct_intake_is_scoped_to_its_receiving_site_and_recording_day_and_excludes_zero_units(): void
    {
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $manager = User::create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online@example.com',
            'password' => 'password123', 'type' => 'online-manager',
        ]);
        $online->update(['store_manager_id' => StoreManager::create(['user_id' => $manager->id, 'status' => 'active'])->id]);
        $product = $this->createLegacyProduct($online, 'Brass tray', amount: 0);

        $this->travelTo(CarbonImmutable::parse('2026-12-16 20:59:59 UTC'));
        $reference = $this->signInPortal($manager)->postJson('/api/online-manager/product-requests/direct-add', [
            'product_id' => $product->id, 'quantity' => 6,
        ])->assertCreated()->json('data.request.number');
        // The current write API rejects zero. An old zero-unit record still must not appear.
        ProductRequest::create([
            'type' => 'addition', 'status' => 'approved', 'quantity' => 0, 'store_id' => $online->id,
            'requester_name' => 'Online Manager', 'resolved_product_id' => $product->id, 'reviewed_at' => now(),
        ]);
        $this->travelTo(CarbonImmutable::parse('2026-12-16 21:00:00 UTC'));
        $warehouseRef = $this->signInPortal($this->createAdmin())->postJson('/api/admin/product-requests/direct-add', [
            'store_id' => $warehouse->id, 'product_id' => $product->id, 'quantity' => 10,
        ])->assertCreated()->json('data.request.number');

        $balances = StoreStockBalance::pluck('quantity', 'store_id');
        $this->getJson('/api/admin/daily-log?store_id='.$warehouse->id)->assertOk()
            ->assertJsonPath('data.date', '2026-12-17')->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.reference', $warehouseRef)
            ->assertJsonPath('data.movements.0.quantity_delta', 10);
        $this->getJson('/api/admin/daily-log?date=2026-12-16')->assertOk()->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.reference', $reference);
        $this->signInPortal($manager)->getJson('/api/online-manager/daily-log?store_id='.$warehouse->id)
            ->assertOk()->assertJsonPath('data.movements', [])->assertJsonMissing(['reference' => $warehouseRef]);
        $this->getJson('/api/online-manager/daily-log?date=2026-12-16')->assertOk()
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'stock_intake')
            ->assertJsonPath('data.movements.0.actor', 'Online Manager')
            ->assertJsonPath('data.movements.0.store_id', $online->id)
            ->assertJsonPath('data.movements.0.reference', $reference)
            ->assertJsonPath('data.movements.0.quantity_delta', 6)
            ->assertJsonPath('data.movements.0.occurred_at', '2026-12-16T20:59:59+00:00');
        $this->assertEquals($balances, StoreStockBalance::pluck('quantity', 'store_id'));
    }

    public function test_link_at_damascus_midnight_keeps_the_receiving_card_and_original_reviewer_once(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $proposed = $this->createProduct($branch, 'Small box');
        $received = $this->createProduct($branch, 'Large box', amount: 2);
        Storage::fake('public');
        $photo = $this->addProductPhoto($received, 'wooden-box.jpg');
        $admin = $this->createAdmin();

        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:59:59 UTC'));
        $request = $this->signInPortal($manager)->postJson('/api/store-manager/product-requests', [
            'type' => 'addition', 'product_id' => $proposed->id, 'quantity' => 3,
        ])->assertCreated()->json('data.request');

        $this->travelTo(CarbonImmutable::parse('2026-12-15 21:00:00 UTC'));
        $this->signInPortal($admin);
        $review = '/api/admin/product-requests/'.$request['id'].'/review';
        $this->postJson($review, ['decision' => 'link', 'linked_product_id' => $received->id])
            ->assertOk()->assertJsonPath('data.request.status', 'linked');
        $admin->update(['first_name' => 'Renamed']);
        $this->postJson($review, ['decision' => 'approve'])->assertOk()->assertJsonPath('data.request.status', 'linked');

        $balances = StoreStockBalance::pluck('quantity', 'product_id');
        $this->assertSame(5, $balances[$received->id]);
        $this->getJson('/api/admin/daily-log?date=2026-12-15')->assertOk()->assertJsonPath('data.movements', []);
        $movement = $this->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonPath('data.date', '2026-12-16')
            ->assertJsonPath('data.entries', [])
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'stock_intake')
            ->assertJsonPath('data.movements.0.reference', $request['number'])
            ->assertJsonPath('data.movements.0.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.movements.0.direction', 'in')
            ->assertJsonPath('data.movements.0.quantity_delta', 3)
            ->assertJsonPath('data.movements.0.product_id', $received->id)
            ->assertJsonPath('data.movements.0.product_name', 'Large box')
            ->assertJsonPath('data.movements.0.image_urls', [$photo])
            ->assertJsonPath('data.movements.0.store_id', $branch->id)
            ->assertJsonPath('data.movements.0.store_name', $branch->name)
            ->assertJsonMissingPath('data.movements.0.counterparty')
            ->assertJsonPath('data.movements.0.actor', 'Admin User')
            ->json('data.movements.0');
        $this->signInPortal($manager)->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.movements', [$movement]);
        $this->assertEquals($balances, StoreStockBalance::pluck('quantity', 'product_id'));
    }
}

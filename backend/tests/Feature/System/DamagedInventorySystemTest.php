<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DamagedInventorySystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_damaged_return_is_shared_and_repair_adds_stock_at_the_branch_that_receives_it(): void
    {
        [$classifyingManager, , $classifyingBranch] = $this->createStoreManagerWithStore('damage-classifier@example.com', 'Classifying Branch');
        [$receivingManager, , $receivingBranch] = $this->createStoreManagerWithStore('damage-receiver@example.com', 'Repair Receiving Branch');
        [, $customer] = $this->createCustomer('damage-customer@example.com');
        $product = $this->createLegacyProduct($classifyingBranch, 'Damaged Return Bowl', oldPrice: 100, newPrice: 100, amount: 0);
        $classifyingBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $classifyingBranch->id,
            'quantity' => 2,
            'reserved_quantity' => 1,
        ]);
        $receivingBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $receivingBranch->id,
            'quantity' => 3,
            'reserved_quantity' => 1,
        ]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-DAMAGED',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 100,
            'total_price_after_coupon' => 100,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => 100,
            'product_snapshot' => ['product_id' => $product->id, 'name' => 'Damaged Return Bowl', 'image' => 'bowl.jpg', 'price' => 100],
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $classifyingBranch->id,
            'movement_type' => 'opening_balance',
            'source_type' => 'test_fixture',
            'source_id' => $classifyingBranch->id,
            'signed_amount' => 120,
            'recorded_by_user_id' => $classifyingManager->id,
            'posted_at' => now(),
        ]);

        $draft = $this->signInPortal($classifyingManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_damaged',
                'reason' => 'arrival_damage',
            ]],
        ])->assertCreated();
        $visitId = $draft->json('data.visit.id');
        $product->update(['new_price' => 75]);
        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 100])->assertOk();

        $this->assertSame(2, (int) $classifyingBalance->fresh()->quantity);
        $damagedId = (int) DB::table('damaged_inventory_units')->value('id');
        $this->assertDatabaseHas('damaged_inventory_units', [
            'id' => $damagedId,
            'customer_return_visit_item_id' => $draft->json('data.visit.items.0.id'),
            'unit_amount' => 100,
            'classified_by_user_id' => $classifyingManager->id,
            'classified_store_id' => $classifyingBranch->id,
            'current_store_id' => $classifyingBranch->id,
            'status' => 'damaged',
        ]);

        $this->signInPortal($receivingManager)->getJson('/api/store-manager/damaged-inventory')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.unit_amount', 100)
            ->assertJsonPath('data.items.0.classified_by.id', $classifyingManager->id)
            ->assertJsonPath('data.items.0.classified_store.name', $classifyingBranch->name)
            ->assertJsonPath('data.items.0.current_store.name', $classifyingBranch->name)
            ->assertJsonPath('data.items.0.current_store.kind', 'physical');

        $this->postJson('/api/store-manager/damaged-inventory/'.$damagedId.'/repair-receipt', ['note' => 'Repaired and inspected at receiving branch.'])
            ->assertOk()
            ->assertJsonPath('data.item.status', 'released')
            ->assertJsonPath('data.item.unit_amount', 100)
            ->assertJsonPath('data.item.repair_received_by.id', $receivingManager->id)
            ->assertJsonPath('data.item.repair_received_store.id', $receivingBranch->id);
        $this->postJson('/api/store-manager/damaged-inventory/'.$damagedId.'/repair-receipt', ['note' => 'Retry.'])
            ->assertOk()
            ->assertJsonPath('data.item.status', 'released');

        $this->assertSame(4, (int) $receivingBalance->fresh()->quantity);
        $this->assertSame(1, (int) $receivingBalance->fresh()->reserved_quantity);

        $onlineManager = $this->createOnlineManager();
        OnlineSourcePreference::query()->updateOrCreate(
            ['store_id' => $receivingBranch->id],
            ['enabled' => true],
        );
        OnlineProductSourcePreference::query()->updateOrCreate(
            ['product_id' => $product->id, 'store_id' => $receivingBranch->id],
            ['visible' => false],
        );
        $this->signInPortal($onlineManager)->getJson('/api/online-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.available_quantity', 0);
        OnlineProductSourcePreference::query()->where('product_id', $product->id)->where('store_id', $receivingBranch->id)->update(['visible' => true]);
        $this->getJson('/api/online-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.available_quantity', 3);
    }

    public function test_in_store_damage_removes_only_available_stock_and_records_the_classifier(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('in-store-damage@example.com', 'In Store Damage Branch');
        $product = $this->createLegacyProduct($branch, 'Shelf Damage Bowl', oldPrice: 100, newPrice: 85.25, amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 4,
            'reserved_quantity' => 3,
        ]);

        $this->signInPortal($manager)->postJson('/api/store-manager/damaged-inventory', [
            'product_id' => $product->id,
            'quantity' => 2,
            'reason' => 'in_store_damage',
        ])->assertStatus(409);
        $this->assertSame(4, (int) $balance->fresh()->quantity);
        $this->assertSame(0, DB::table('damaged_inventory_units')->count());

        $this->postJson('/api/store-manager/damaged-inventory', [
            'product_id' => $product->id,
            'quantity' => 1,
            'reason' => 'in_store_damage',
        ])->assertCreated()
            ->assertJsonPath('data.items.0.classified_by.id', $manager->id)
            ->assertJsonPath('data.items.0.unit_amount', 85.25);

        $product->update(['new_price' => 60]);
        $this->getJson('/api/store-manager/damaged-inventory')
            ->assertOk()
            ->assertJsonPath('data.items.0.unit_amount', 85.25);

        $this->assertSame(3, (int) $balance->fresh()->quantity);
        $this->assertSame(3, (int) $balance->fresh()->reserved_quantity);
        $this->assertSame(0, $balance->fresh()->availableQuantity());
        $this->assertDatabaseHas('damaged_inventory_units', [
            'product_id' => $product->id,
            'classified_by_user_id' => $manager->id,
            'classified_store_id' => $branch->id,
            'current_store_id' => $branch->id,
            'classification_reason' => 'in_store_damage',
            'unit_amount' => 85.25,
            'status' => 'damaged',
        ]);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'return-online-manager@example.com',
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

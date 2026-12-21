<?php

namespace Tests\Feature\onlineManagers;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\online\OnlineInventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class OnlineStoreSourceTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_online_availability_sums_selected_sources_once_and_preserves_hidden_product_choices(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branchA] = $this->createStoreManagerWithStore('branch-a@example.com', 'Branch A');
        [, , $branchB] = $this->createStoreManagerWithStore('branch-b@example.com', 'Branch B');
        $branchA->update(['status' => 'open']);
        $branchB->update(['status' => 'open']);
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createLegacyProduct($branchA, 'Copper Tray', amount: 90);

        foreach ([[$branchA, 3], [$branchB, 3], [$warehouse, 7], [$onlineStore, 0]] as [$store, $quantity]) {
            StoreStockBalance::query()->create([
                'product_id' => $product->id,
                'store_id' => $store->id,
                'quantity' => $quantity,
            ]);
        }

        foreach ([$branchA, $branchB, $warehouse] as $source) {
            OnlineSourcePreference::query()->create([
                'store_id' => $source->id,
                'enabled' => true,
            ]);
            OnlineProductSourcePreference::query()->create([
                'product_id' => $product->id,
                'store_id' => $source->id,
                'visible' => true,
            ]);
        }

        OnlineWarehouseAllowance::query()->create([
            'product_id' => $product->id,
            'granted_quantity' => 2,
            'consumed_quantity' => 0,
        ]);

        $this->signInPortal($onlineManager);

        $initialCatalog = $this->getJson('/api/online-manager/products')
            ->assertOk()
            // The product details window shows the shared QR code beside the product code.
            ->assertJsonPath('data.products.0.qr_code', $product->fresh()->qr_code)
            ->assertJsonPath('data.products.0.own_stock', 0)
            ->assertJsonPath('data.products.0.available_quantity', 8);

        $warehouseSource = collect($initialCatalog->json('data.products.0.sources'))
            ->firstWhere('store_id', $warehouse->id);
        $this->assertSame(2, $warehouseSource['available_quantity']);
        $this->assertSame(2, $warehouseSource['warehouse_allowance_remaining']);
        $this->assertArrayNotHasKey('physical_quantity', $warehouseSource);

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);
        $this->assertSame(8, app(OnlineInventoryService::class)->customerAvailability([$product])[$product->id]);

        $this->putJson('/api/online-manager/sources/'.$branchB->id.'/status', [
            'enabled' => false,
        ])->assertOk();

        $hiddenSourceCatalog = $this->getJson('/api/online-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.available_quantity', 5);
        $branchBSource = collect($hiddenSourceCatalog->json('data.products.0.sources'))
            ->firstWhere('store_id', $branchB->id);
        $this->assertFalse($branchBSource['enabled']);
        $this->assertTrue($branchBSource['visible']);

        $this->putJson('/api/online-manager/sources/'.$branchB->id.'/status', [
            'enabled' => true,
        ])->assertOk();

        $this->putJson('/api/online-manager/products/'.$product->id.'/sources/'.$branchA->id, [
            'visible' => false,
        ])->assertOk();

        $hiddenProductCatalog = $this->getJson('/api/online-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.available_quantity', 5);
        $branchASource = collect($hiddenProductCatalog->json('data.products.0.sources'))
            ->firstWhere('store_id', $branchA->id);
        $this->assertTrue($branchASource['enabled']);
        $this->assertFalse($branchASource['visible']);
    }

    public function test_online_manager_can_persist_and_read_back_source_priority(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branchA] = $this->createStoreManagerWithStore('branch-order-a@example.com', 'Branch A');
        [, , $branchB] = $this->createStoreManagerWithStore('branch-order-b@example.com', 'Branch B');
        $this->signInPortal($onlineManager);

        $current = $this->getJson('/api/online-manager/products')->assertOk();
        $currentIds = collect($current->json('data.sources'))->pluck('store_id')->all();
        $requestedOrder = array_reverse($currentIds);
        self::assertContains($branchA->id, $requestedOrder);
        self::assertContains($branchB->id, $requestedOrder);

        $response = $this->putJson('/api/online-manager/sources/order', [
            'store_ids' => $requestedOrder,
        ])
            ->assertOk()
            ->assertJsonPath('data.sources.0.store_id', $requestedOrder[0]);

        foreach ($requestedOrder as $index => $storeId) {
            $this->assertDatabaseHas('online_source_preferences', [
                'store_id' => $storeId,
                'sort_order' => $index + 1,
            ]);
        }

        self::assertSame(
            $requestedOrder,
            collect($response->json('data.sources'))->pluck('store_id')->all(),
        );
    }

    public function test_only_admin_can_grant_warehouse_stock_and_grant_cannot_exceed_physical_quantity(): void
    {
        $admin = $this->createAdmin();
        [, , $branch] = $this->createStoreManagerWithStore();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($branch, 'Warehouse Plate', amount: 25);

        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $warehouse->id,
            'quantity' => 7,
        ]);

        $this->signInPortal($admin);

        $this->putJson('/api/admin/warehouse-allowances/'.$product->id, [
            'quantity' => 8,
        ])->assertUnprocessable();

        $this->assertDatabaseMissing('online_warehouse_allowances', [
            'product_id' => $product->id,
        ]);

        $this->putJson('/api/admin/warehouse-allowances/'.$product->id, [
            'quantity' => 2,
        ])->assertOk()
            ->assertJsonPath('data.allowance.warehouse_quantity', 7)
            ->assertJsonPath('data.allowance.granted_quantity', 2)
            ->assertJsonPath('data.allowance.remaining_quantity', 2);

        $this->getJson('/api/admin/warehouse-allowances')
            ->assertOk()
            ->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonPath('data.products.0.granted_quantity', 2);

        $this->signInPortal($this->createOnlineManager());

        $this->putJson('/api/admin/warehouse-allowances/'.$product->id, [
            'quantity' => 1,
        ])->assertForbidden();
    }

    public function test_customer_catalog_keeps_legacy_stock_until_a_product_has_location_balances(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Legacy Bowl', amount: 12);

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);
        $this->assertSame(12, app(OnlineInventoryService::class)->customerAvailability([$product])[$product->id]);
    }

    public function test_adding_a_location_managed_product_to_a_cart_does_not_reserve_stock(): void
    {
        [$customerUser] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Cart Stock Bowl', amount: 20);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 3,
        ]);

        $this->signInPortal($customerUser);

        $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 2,
        ])->assertConflict()->assertJsonPath('code', 'sold_out');
        OnlineSourcePreference::query()->create(['store_id' => $branch->id, 'enabled' => true]);
        OnlineProductSourcePreference::query()->create(['product_id' => $product->id, 'store_id' => $branch->id, 'visible' => true]);

        $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 2,
        ])->assertCreated()->assertJsonMissingPath('data.product_cart.product.amount')->assertJsonPath('data.product_cart.product.in_stock', true);
        $this->assertSame(3, app(OnlineInventoryService::class)->customerAvailability([$product])[$product->id]);

        $this->assertSame(3, (int) $balance->fresh()->quantity);
        $this->assertSame(0, $balance->fresh()->reserved_quantity);
    }

    public function test_online_store_stock_is_included_once_without_being_a_selectable_source(): void
    {
        $onlineManager = $this->createOnlineManager();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Online Only Bowl', amount: 40);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $onlineStore->id,
            'quantity' => 4,
        ]);

        $this->signInPortal($onlineManager);

        $managerProducts = $this->getJson('/api/online-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.own_stock', 4)
            ->assertJsonPath('data.products.0.available_quantity', 4);
        $this->assertFalse(collect($managerProducts->json('data.products.0.sources'))
            ->contains('store_id', $onlineStore->id));

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);
        $this->assertSame(4, app(OnlineInventoryService::class)->customerAvailability([$product])[$product->id]);
    }

    public function test_customer_and_online_manager_availability_excludes_transfer_reservations(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore('source@example.com', 'Transfer Source');
        $product = $this->createLegacyProduct($branch, 'Reserved Transfer Bowl', amount: 40);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 5,
            'reserved_quantity' => 2,
        ]);
        OnlineSourcePreference::query()->create([
            'store_id' => $branch->id,
            'enabled' => true,
        ]);
        OnlineProductSourcePreference::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'visible' => true,
        ]);

        $this->signInPortal($onlineManager);

        $managerProducts = $this->getJson('/api/online-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.own_stock', 0)
            ->assertJsonPath('data.products.0.available_quantity', 3);
        $source = collect($managerProducts->json('data.products.0.sources'))
            ->firstWhere('store_id', $branch->id);
        $this->assertSame(5, $source['location_quantity']);
        $this->assertSame(3, $source['available_quantity']);

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonMissingPath('data.products.0.amount')->assertJsonPath('data.products.0.in_stock', true);
        $this->assertSame(3, app(OnlineInventoryService::class)->customerAvailability([$product])[$product->id]);
    }

    public function test_the_warehouse_source_reports_what_is_offered_now(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore('source@example.com', 'Branch');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($branch, 'Granted Bowl', amount: 40);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $warehouse->id,
            'quantity' => 4,
            'reserved_quantity' => 1,
        ]);
        $allowance = OnlineWarehouseAllowance::query()->create([
            'product_id' => $product->id,
            'granted_quantity' => 9,
            'consumed_quantity' => 4,
        ]);

        $this->signInPortal($onlineManager);
        $warehouseSource = fn (): array => collect($this->getJson('/api/online-manager/products')->assertOk()->json('data.products.0.sources'))
            ->firstWhere('store_id', $warehouse->id);

        // 5 of the grant are unsold but only 3 are available in the warehouse.
        $this->assertSame(3, $warehouseSource()['offered_quantity']);
        $this->assertArrayNotHasKey('location_quantity', $warehouseSource());
        // The physical warehouse balance (4) never reaches the online manager's catalog (ADR 0006).
        $this->assertNotContains(4, array_values(array_filter($warehouseSource(), 'is_int')));

        $allowance->update(['consumed_quantity' => 9]);
        $this->assertSame(0, $warehouseSource()['offered_quantity']);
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

        Store::query()
            ->where('system_key', 'online-store')
            ->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

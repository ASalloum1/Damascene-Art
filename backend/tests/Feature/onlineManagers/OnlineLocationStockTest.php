<?php

namespace Tests\Feature\onlineManagers;

use App\Models\OnlineWarehouseAllowance;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * ADR 0006: the online manager sees branch stock, the online store and the warehouse grant,
 * never the physical warehouse quantity.
 */
class OnlineLocationStockTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** Distinctive so that any appearance in a response body is a leak. */
    private const PHYSICAL_WAREHOUSE_QUANTITY = 7919;

    public function test_online_manager_sees_branches_the_online_store_and_the_warehouse_grant_only(): void
    {
        [$product, $branchA, $branchB, $onlineStore, $warehouse] = $this->stockedProduct();
        $this->signInPortal($this->createOnlineManager());

        $response = $this->getJson('/api/online-manager/location-stock/'.$product->id)->assertOk();

        $this->assertSame([
            ['store_id' => $branchA->id, 'name' => 'Branch A', 'kind' => 'branch', 'quantity' => 3],
            ['store_id' => $branchB->id, 'name' => 'Branch B', 'kind' => 'branch', 'quantity' => 0],
            ['store_id' => $onlineStore->id, 'name' => $onlineStore->name, 'kind' => 'online', 'quantity' => 5],
            ['store_id' => $warehouse->id, 'name' => $warehouse->name, 'kind' => 'warehouse_grant', 'quantity' => 3],
        ], $response->json('data.locations'));
        $this->assertStringNotContainsString((string) self::PHYSICAL_WAREHOUSE_QUANTITY, $response->getContent());
    }

    public function test_the_warehouse_row_is_what_is_offered_now(): void
    {
        [$product, , , , $warehouse] = $this->stockedProduct();
        $this->signInPortal($this->createOnlineManager());
        $row = fn (): int => $this->getJson('/api/online-manager/location-stock/'.$product->id)->assertOk()->json('data.locations.3.quantity');

        OnlineWarehouseAllowance::query()->where('product_id', $product->id)->update(['granted_quantity' => 5, 'consumed_quantity' => 5]);
        $this->assertSame(0, $row());

        // Less is available than remains granted: the row shows what can be sold, never the physical figure.
        OnlineWarehouseAllowance::query()->where('product_id', $product->id)->update(['granted_quantity' => 9, 'consumed_quantity' => 0]);
        StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $warehouse->id)
            ->update(['reserved_quantity' => self::PHYSICAL_WAREHOUSE_QUANTITY - 2]);
        $this->assertSame(2, $row());
        $this->assertStringNotContainsString((string) self::PHYSICAL_WAREHOUSE_QUANTITY, $this->getJson('/api/online-manager/location-stock/'.$product->id)->getContent());
    }

    public function test_a_new_card_has_every_location_at_zero(): void
    {
        $this->stockedProduct();
        $this->signInPortal($this->createOnlineManager());

        $response = $this->getJson('/api/online-manager/location-stock')->assertOk();

        $this->assertSame([0, 0, 0, 0], array_column($response->json('data.locations'), 'quantity'));
        $this->assertStringNotContainsString((string) self::PHYSICAL_WAREHOUSE_QUANTITY, $response->getContent());
        $this->getJson('/api/online-manager/location-stock/999999')->assertNotFound();
    }

    public function test_location_stock_is_closed_to_guests_and_other_roles(): void
    {
        [$product] = $this->stockedProduct();
        $url = '/api/online-manager/location-stock/'.$product->id;
        $this->getJson($url)->assertUnauthorized();

        [$branchManager] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $this->signInPortal($branchManager);
        $this->getJson($url)->assertForbidden();

        $this->signInPortal($this->createAdmin());
        $this->getJson($url)->assertForbidden();

        [$customer] = $this->createCustomer();
        $this->signInPortal($customer);
        $this->getJson($url)->assertUnauthorized();
    }

    public function test_review_list_hides_the_warehouse_snapshot_of_an_admin_addition(): void
    {
        [$product, , , , $warehouse] = $this->stockedProduct();
        $this->signInPortal($this->createAdmin());
        $requestId = $this->postJson('/api/admin/product-requests/direct-add', [
            'store_id' => $warehouse->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()
            ->assertJsonPath('data.request.impact.before.quantity', self::PHYSICAL_WAREHOUSE_QUANTITY)
            ->json('data.request.id');

        $this->signInPortal($this->createOnlineManager());
        $response = $this->getJson('/api/online-manager/product-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.impact', null);

        // A decision on an already resolved request echoes it back.
        $replay = $this->postJson('/api/online-manager/product-requests/'.$requestId.'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.impact', null);

        foreach ([$response, $replay] as $payload) {
            foreach ([self::PHYSICAL_WAREHOUSE_QUANTITY, self::PHYSICAL_WAREHOUSE_QUANTITY + 2] as $quantity) {
                $this->assertStringNotContainsString('"quantity":'.$quantity, $payload->getContent());
            }
        }
    }

    /** @return array{0: Product, 1: Store, 2: Store, 3: Store, 4: Store} */
    private function stockedProduct(): array
    {
        [, , $branchA] = $this->createStoreManagerWithStore('branch-a@example.com', 'Branch A');
        [, , $branchB] = $this->createStoreManagerWithStore('branch-b@example.com', 'Branch B');
        $branchA->update(['status' => 'active']);
        $branchB->update(['status' => 'active']);
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($branchA, 'Copper Tray', amount: 90);

        foreach ([[$branchA, 3], [$onlineStore, 5], [$warehouse, self::PHYSICAL_WAREHOUSE_QUANTITY]] as [$store, $quantity]) {
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => $quantity]);
        }
        OnlineWarehouseAllowance::query()->create(['product_id' => $product->id, 'granted_quantity' => 4, 'consumed_quantity' => 1]);

        return [$product, $branchA, $branchB, $onlineStore, $warehouse];
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Reviewer',
            'email' => 'online-reviewer@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

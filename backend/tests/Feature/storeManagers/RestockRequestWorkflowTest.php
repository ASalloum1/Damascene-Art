<?php

namespace Tests\Feature\storeManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\ProductRequestService;
use App\Services\backoffice\RestockReviewService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class RestockRequestWorkflowTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_submits_a_grouped_restock_request_with_optional_line_quantities_without_changing_stock(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        [, , $otherStore] = $this->createStoreManagerWithStore('other@example.com', 'Other Store');
        $first = $this->createLegacyProduct($otherStore, 'Copper Tray');
        $second = $this->createLegacyProduct($otherStore, 'Mosaic Mirror');
        StoreStockBalance::query()->create(['product_id' => $first->id, 'store_id' => $store->id, 'quantity' => 4]);
        StoreStockBalance::query()->create(['product_id' => $second->id, 'store_id' => $store->id, 'quantity' => 1]);

        $this->signInPortal($manager);

        $request = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [
                ['product_id' => $first->id, 'quantity' => 3],
                ['product_id' => $second->id, 'quantity' => null],
            ],
        ])
            ->assertCreated()
            ->assertJsonPath('data.request.type', 'restock')
            ->assertJsonPath('data.request.status', 'pending')
            ->assertJsonPath('data.request.store.id', $store->id)
            ->assertJsonCount(2, 'data.request.lines')
            ->assertJsonPath('data.request.lines.0.product.id', $first->id)
            ->assertJsonPath('data.request.lines.0.quantity', 3)
            ->assertJsonPath('data.request.lines.0.current_balance', 4)
            ->assertJsonPath('data.request.lines.1.product.id', $second->id)
            ->assertJsonPath('data.request.lines.1.quantity', null)
            ->assertJsonPath('data.request.lines.1.current_balance', 1)
            ->json('data.request');

        $this->assertDatabaseCount('restock_requests', 1);
        $this->assertDatabaseCount('product_requests', 2);
        $this->assertDatabaseHas('product_requests', [
            'id' => $request['lines'][1]['id'],
            'type' => 'restock',
            'restock_request_id' => (int) str_replace('restock-', '', $request['id']),
            'quantity' => null,
        ]);
        $this->assertSame(4, (int) StoreStockBalance::query()->where('product_id', $first->id)->where('store_id', $store->id)->value('quantity'));
        $this->assertSame(1, (int) StoreStockBalance::query()->where('product_id', $second->id)->where('store_id', $store->id)->value('quantity'));
        $this->assertSame(6, (int) $first->fresh()->amount);

        $this->getJson('/api/store-manager/product-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.id', $request['id'])
            ->assertJsonPath('data.requests.0.type', 'restock')
            ->assertJsonCount(2, 'data.requests.0.lines');
    }

    public function test_the_list_of_requests_asks_the_database_as_often_for_twelve_as_for_two(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($store, 'Copper Tray');
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 50]);
        $this->signInPortal($manager);
        $ask = function (int $times) use ($admin, $manager, $store, $product, $warehouse): void {
            foreach (range(1, $times) as $_) {
                $line = app(ProductRequestService::class)->submitRestock($manager, $store, [['product_id' => $product->id, 'quantity' => 2]])['lines'][0]['id'];
                app(RestockReviewService::class)->allocate($admin, $line, ['source_store_id' => $warehouse->id, 'quantity' => 1, 'idempotency_key' => "line-{$line}"]);
            }
        };
        $queries = function (int $requests): int {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->getJson('/api/store-manager/product-requests')->assertOk()->assertJsonCount($requests, 'data.requests')
                ->assertJsonPath('data.requests.0.lines.0.allocations.0.quantity', 1);

            return count(DB::getQueryLog());
        };

        $ask(2);
        $forTwo = $queries(2);
        $ask(10);
        $this->assertLessThanOrEqual($forTwo, $queries(12));
    }

    public function test_managers_can_request_a_catalog_product_their_store_has_never_held(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createOnlineManager();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other Store');
        $product = $this->createLegacyProduct($other, 'First delivery');
        StoreStockBalance::query()->create(['store_id' => $other->id, 'product_id' => $product->id, 'quantity' => 3]);

        foreach ([
            [$manager, $branch, '/api/store-manager/product-requests', ['type' => 'restock']],
            [$onlineManager, $onlineStore, '/api/online-manager/product-requests/restock', []],
        ] as [$actor, $site, $endpoint, $fields]) {
            $balance = ['store_id' => $site->id, 'product_id' => $product->id];
            $this->assertDatabaseMissing('store_stock_balances', $balance);
            $this->signInPortal($actor);
            $this->postJson($endpoint, $fields + ['items' => [['product_id' => $product->id]]])
                ->assertCreated()
                ->assertJsonPath('data.request.status', 'pending')
                ->assertJsonPath('data.request.store.id', $site->id)
                ->assertJsonPath('data.request.lines.0.product.id', $product->id)
                ->assertJsonPath('data.request.lines.0.current_balance', 0);
            $this->assertDatabaseMissing('store_stock_balances', $balance);
        }
    }

    public function test_restock_submission_rejects_duplicate_products_and_zero_estimates(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Copper Tray');
        $this->signInPortal($manager);

        $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 0],
                ['product_id' => $product->id, 'quantity' => 2],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['items.0.quantity', 'items.1.product_id']);

        $this->assertDatabaseCount('restock_requests', 0);
        $this->assertDatabaseCount('product_requests', 0);
    }

    public function test_admin_sees_restock_groups_while_online_review_queue_does_not(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Copper Tray');
        $this->signInPortal($branchManager);
        $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id]],
        ])->assertCreated();

        $this->signInPortal($this->createAdmin());
        $this->getJson('/api/admin/product-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.type', 'restock')
            ->assertJsonPath('data.requests.0.lines.0.product.image', 'mosaic-mirror.jpg');

        $onlineManager = $this->createOnlineManager();
        $this->signInPortal($onlineManager);
        $this->getJson('/api/online-manager/product-requests')
            ->assertOk()
            ->assertJsonCount(0, 'data.requests');
    }

    public function test_online_manager_can_submit_a_restock_request_and_read_only_own_history(): void
    {
        $onlineManager = $this->createOnlineManager();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createLegacyProduct($onlineStore, 'Mosaic Mirror');
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $onlineStore->id, 'quantity' => 2]);

        $this->signInPortal($onlineManager);
        $request = $this->postJson('/api/online-manager/product-requests/restock', [
            'items' => [['product_id' => $product->id, 'quantity' => null]],
        ])
            ->assertCreated()
            ->assertJsonPath('data.request.store.id', $onlineStore->id)
            ->assertJsonPath('data.request.lines.0.quantity', null)
            ->json('data.request');

        $this->getJson('/api/online-manager/product-requests/mine')
            ->assertOk()
            ->assertJsonPath('data.requests.0.id', $request['id'])
            ->assertJsonPath('data.requests.0.lines.0.product.id', $product->id);

        $this->postJson('/api/online-manager/product-requests/restock', [
            'items' => [['product_id' => $product->id, 'quantity' => 0]],
        ])->assertUnprocessable();

        $this->assertDatabaseCount('restock_requests', 1);
        $this->assertSame(2, (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $onlineStore->id)->value('quantity'));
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
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

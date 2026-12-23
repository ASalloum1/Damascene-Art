<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\ProductRequest;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #243 (13b): a store has one stored name, in Arabic for the two system locations. The English
 * workbench lines name those two by their kind ("Online Store", "Central Warehouse"); a branch
 * keeps its stored name, and the Arabic lines keep every stored name.
 */
class DashboardEnglishStoreNamesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_workbench_names_the_system_locations_by_kind_in_english(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('names-branch@example.com', 'Al-Midan Branch');
        $warehouse = $this->systemStore('central-warehouse');
        $online = $this->systemStore('online-store');
        $product = $this->createProduct($branch, 'Mosaic Mirror');

        StockTransfer::query()->create([
            'from_store_id' => $branch->id, 'to_store_id' => $online->id, 'product_id' => $product->id,
            'product_name' => $product->name, 'quantity' => 2, 'status' => 'awaiting_sender', 'created_by_user_id' => $manager->id,
        ]);
        StockTransfer::query()->create([
            'from_store_id' => $warehouse->id, 'to_store_id' => $branch->id, 'product_id' => $product->id,
            'product_name' => $product->name, 'quantity' => 1, 'status' => 'in_transit', 'created_by_user_id' => $manager->id,
        ]);

        $tasks = $this->workbenchTasks($manager, '/api/store-manager/dashboard');

        $outgoing = $tasks->firstWhere('key', 'outgoing_transfers_awaiting_dispatch');
        $this->assertStringContainsString('Destination: Online Store', $outgoing['en']['subtitle']);
        $this->assertSame('To Online Store', $outgoing['en']['counterparty']);
        $this->assertStringContainsString('المتجر الإلكتروني', $outgoing['ar']['subtitle']);

        $incoming = $tasks->firstWhere('key', 'incoming_transfers_awaiting_receipt');
        $this->assertStringContainsString('Sent: 1 piece from Central Warehouse', $incoming['en']['subtitle']);
        $this->assertSame('From Central Warehouse', $incoming['en']['counterparty']);
        $this->assertStringContainsString('من المستودع المركزي', $incoming['ar']['subtitle']);
    }

    public function test_online_workbench_names_the_warehouse_by_kind_and_a_branch_by_its_name_in_english(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore('names-online-branch@example.com', 'Al-Midan Branch');
        [, $customer] = $this->createCustomer('names-online-customer@example.com');
        $warehouseAllocation = $this->incomingAllocation($customer->id, 'ORD-FROM-WAREHOUSE', $this->systemStore('central-warehouse'));
        $branchAllocation = $this->incomingAllocation($customer->id, 'ORD-FROM-BRANCH', $branch);

        $tasks = $this->workbenchTasks($onlineManager, '/api/online-manager/dashboard')
            ->where('key', 'incoming_allocations_awaiting_receipt')
            ->keyBy('item_id');

        $fromWarehouse = $tasks[$warehouseAllocation->id];
        $this->assertStringContainsString('Sent: 1 piece from Central Warehouse', $fromWarehouse['en']['subtitle']);
        $this->assertSame('From Central Warehouse', $fromWarehouse['en']['counterparty']);
        $this->assertStringContainsString('الكمية المرسلة: قطعة واحدة من المستودع المركزي', $fromWarehouse['ar']['subtitle']);

        $fromBranch = $tasks[$branchAllocation->id];
        $this->assertStringContainsString('Sent: 1 piece from Al-Midan Branch', $fromBranch['en']['subtitle']);
        $this->assertSame('From Al-Midan Branch', $fromBranch['en']['counterparty']);
    }

    public function test_product_request_reviews_name_the_online_store_by_kind_in_english(): void
    {
        $admin = $this->createAdmin();
        $onlineManager = $this->createOnlineManager();
        $online = $this->systemStore('online-store');
        $request = ProductRequest::query()->create([
            'type' => 'addition', 'status' => 'pending', 'requester_id' => $onlineManager->id,
            'requester_name' => 'Online Manager', 'store_id' => $online->id, 'quantity' => 1,
            'proposal' => ['name' => 'Inlaid Box'],
        ]);

        foreach ([[$admin, '/api/admin/dashboard'], [$onlineManager, '/api/online-manager/dashboard']] as [$actor, $url]) {
            $review = $this->workbenchTasks($actor, $url)
                ->where('key', 'product_requests_awaiting_review')
                ->firstWhere('item_id', $request->id);
            $this->assertNotNull($review, $url);
            $this->assertMatchesRegularExpression('/ from Online Store$/', $review['en']['subtitle'], $url);
            $this->assertSame('Online Store', $review['en']['counterparty'], $url);
            $this->assertStringContainsString('المتجر الإلكتروني', $review['ar']['subtitle'], $url);
        }
    }

    public function test_admin_shortage_transfers_name_the_system_locations_by_kind_in_english(): void
    {
        $admin = $this->createAdmin();
        [, , $branch] = $this->createStoreManagerWithStore('names-shortage-branch@example.com', 'Al-Midan Branch');
        $product = $this->createProduct($branch, 'Mosaic Mirror');
        $transfer = StockTransfer::query()->create([
            'from_store_id' => $this->systemStore('central-warehouse')->id, 'to_store_id' => $this->systemStore('online-store')->id,
            'product_id' => $product->id, 'product_name' => $product->name, 'quantity' => 3, 'status' => 'shortage',
            'created_by_user_id' => $admin->id,
        ]);

        $shortage = $this->workbenchTasks($admin, '/api/admin/dashboard')->firstWhere('item_id', $transfer->id);

        $this->assertNotNull($shortage);
        $this->assertStringStartsWith('Central Warehouse → Online Store · ', $shortage['en']['subtitle']);
        $this->assertSame('Central Warehouse · Online Store', $shortage['en']['counterparty']);
        $this->assertStringStartsWith('المستودع المركزي ← المتجر الإلكتروني · ', $shortage['ar']['subtitle']);
    }

    private function systemStore(string $key): Store
    {
        return Store::query()->where('system_key', $key)->firstOrFail();
    }

    /** @return Collection<int, array<string, mixed>> */
    private function workbenchTasks(User $actor, string $url)
    {
        return collect($this->signInPortal($actor)->getJson($url)->assertOk()->json('data.workbench.tasks'));
    }

    private function incomingAllocation(int $customerId, string $orderNumber, Store $from): OrderItemAllocation
    {
        $order = Cart::query()->create([
            'customer_id' => $customerId, 'status' => 'processing', 'order_number' => $orderNumber,
            'payment_method' => 'cash_on_delivery', 'total_price_before_coupon' => '10.00',
            'total_price_after_coupon' => '10.00', 'placed_at' => now(),
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id, 'count' => 1, 'sum_price' => '10.00', 'product_snapshot' => ['name' => 'Inlaid Box'],
        ]);

        return OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id, 'store_id' => $from->id, 'quantity' => 1,
            'stock_type' => 'location', 'fulfillment_status' => 'in_transit',
        ]);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'names-online@example.com',
            'password' => 'password123', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

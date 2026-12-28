<?php

namespace Tests\Feature\System;

use App\Events\FulfillmentStatusChanged;
use App\Models\Cart;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\User;
use App\Services\customers\OrderStockAllocator;
use App\Services\shared\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class OnlineOrderFulfillmentSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public static function wrappingFees(): array
    {
        return [
            'standard' => ['standard', 0],
            'gift' => ['gift', 30],
            'wooden box' => ['wooden_box', 20],
        ];
    }

    #[DataProvider('wrappingFees')]
    public function test_admin_order_list_and_detail_include_the_wrapping_fee(string $type, int $fee): void
    {
        $admin = $this->createAdmin();
        [, $customer] = $this->createCustomer();
        [, , $source] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($source);
        [$order] = $this->createOrder($customer->id, [[$product, $source, 3, 'location', 'reserved']]);
        $order->shipping()->update(['wrapping_type' => $type]);

        $this->signInPortal($admin);
        $list = $this->getJson('/api/admin/orders')->assertOk();
        $detail = $this->getJson('/api/admin/orders/'.$order->id)->assertOk();
        $this->assertSame([$fee, $fee], [
            $list->json('data.orders.0.wrapping_fee'),
            $detail->json('data.order.wrapping_fee'),
        ]);
    }

    public function test_allocated_order_notifications_are_limited_to_sources_and_admin_cannot_bypass_custody(): void
    {
        Event::fake([FulfillmentStatusChanged::class]);
        $admin = $this->createAdmin();
        [, , $categoryBranch] = $this->createStoreManagerWithStore('category@example.com', 'Category Branch');
        [, , $source] = $this->createStoreManagerWithStore('source@example.com', 'Source Branch');
        [, $customer] = $this->createCustomer('private-order@example.com');
        $product = $this->createLegacyProduct($categoryBranch, 'Private Order Vase', amount: 0);
        [$order] = $this->createOrder($customer->id, [[$product, $source, 1, 'location', 'reserved']]);

        app(NotificationService::class)->notifyNewOrder($order);
        $this->assertDatabaseMissing('system_notifications', ['audience' => 'store-manager', 'store_id' => $categoryBranch->id, 'type' => 'order']);
        $notification = SystemNotification::query()->where('audience', 'store-manager')->where('store_id', $source->id)->firstOrFail();
        $this->assertStringNotContainsString('Rama', $notification->description);
        $this->assertStringNotContainsString('300', $notification->description);
        $this->assertStringNotContainsString('300', json_encode($notification->translation, JSON_THROW_ON_ERROR));
        foreach (['shipped', 'cancelled', 'completed', 'returned'] as $status) {
            $this->signInPortal($admin)->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => $status])->assertStatus(409);
        }
        $this->assertSame('new', $order->fresh()->status);
        $this->assertSame(0, (int) $product->fresh()->amount);
        $order->update(['status' => 'shipped', 'shipped_at' => now()]);
        Event::assertNotDispatched(FulfillmentStatusChanged::class);
        $this->signInPortal($admin)->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => 'completed'])
            ->assertOk()->assertJsonPath('data.order.status', 'completed');
        // 16.19: the Admin completing a shipped order updates the online order page without a refresh.
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 1);
        Event::assertDispatched(FulfillmentStatusChanged::class, fn (FulfillmentStatusChanged $event): bool => $event->orderId === $order->id);
    }

    public function test_branch_and_warehouse_tasks_show_the_saved_unit_price_of_a_split_order_line(): void
    {
        $admin = $this->createAdmin();
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [, $customer] = $this->createCustomer('split-task@example.com');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createProduct($branch, newPrice: 120);
        [$order, $allocations] = $this->createOrder($customer->id, [
            [$product, $branch, 3, 'location', 'reserved'],
        ]);
        $allocations[0]->update(['quantity' => 1]);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $allocations[0]->product_cart_id,
            'store_id' => $warehouse->id,
            'quantity' => 2,
            'stock_type' => 'location',
            'fulfillment_status' => 'reserved',
        ]);

        $this->signInPortal($manager)->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonPath('data.tasks.0.quantity', 1)
            ->assertJsonPath('data.tasks.0.unit_price', 100);
        $this->signInPortal($admin)->getJson('/api/admin/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonPath('data.tasks.0.quantity', 2)
            ->assertJsonPath('data.tasks.0.unit_price', 100);
        // The Admin order details name every source of a split line with its own count.
        $this->signInPortal($admin)->getJson('/api/admin/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.items.0.sources', [
                ['name' => $branch->name, 'quantity' => 1],
                ['name' => $warehouse->name, 'quantity' => 2],
            ]);
    }

    public function test_sources_see_only_their_task_and_online_manager_receives_every_piece_before_shipping_one_parcel(): void
    {
        $admin = $this->createAdmin();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Bab Touma');
        $onlineManager = $this->createOnlineManager();
        [$customerUser, $customer] = $this->createCustomer('fulfillment-customer@example.com');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $branchProduct = $this->createLegacyProduct($branch, 'Branch sourced vase', amount: 0);
        $warehouseProduct = $this->createLegacyProduct($branch, 'Warehouse sourced bowl', amount: 0);
        $onlineProduct = $this->createLegacyProduct($branch, 'Online store sourced tray', amount: 0);

        foreach ([[$branchProduct, $branch, 4], [$warehouseProduct, $warehouse, 3], [$onlineProduct, $onlineStore, 0]] as [$product, $store, $quantity]) {
            StoreStockBalance::query()->create([
                'product_id' => $product->id,
                'store_id' => $store->id,
                'quantity' => $quantity,
            ]);
        }

        OnlineSourcePreference::query()->create(['store_id' => $branch->id, 'enabled' => true, 'sort_order' => 1]);
        OnlineSourcePreference::query()->create(['store_id' => $warehouse->id, 'enabled' => true, 'sort_order' => 2]);
        OnlineProductSourcePreference::query()->create(['product_id' => $branchProduct->id, 'store_id' => $branch->id, 'visible' => true]);
        OnlineProductSourcePreference::query()->create(['product_id' => $warehouseProduct->id, 'store_id' => $warehouse->id, 'visible' => true]);
        OnlineWarehouseAllowance::query()->create([
            'product_id' => $warehouseProduct->id,
            'granted_quantity' => 2,
            'consumed_quantity' => 2,
        ]);

        [$order, $allocations] = $this->createOrder($customer->id, [
            [$branchProduct, $branch, 1, 'location', 'reserved'],
            [$warehouseProduct, $warehouse, 1, 'location', 'reserved'],
            [$onlineProduct, $onlineStore, 1, 'location', 'received'],
        ]);

        $branchTasks = $this->signInPortal($branchManager)->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonCount(1, 'data.tasks')
            ->assertJsonPath('data.tasks.0.order_number', $order->order_number)
            ->assertJsonPath('data.tasks.0.quantity', 1)
            ->assertJsonPath('data.tasks.0.destination.name', $onlineStore->name);
        $branchTasks->assertJsonMissing(['customer' => 'Rama Ali']);
        $branchTasks->assertJsonMissing(['email' => 'fulfillment-customer@example.com']);
        $branchTasks->assertJsonMissing(['name' => $warehouse->name]);

        $this->signInPortal($admin)->getJson('/api/admin/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonCount(1, 'data.tasks')
            ->assertJsonPath('data.tasks.0.product_name', 'Warehouse sourced bowl')
            ->assertJsonMissing(['email' => 'fulfillment-customer@example.com']);

        $this->signInPortal($branchManager)->getJson('/api/store-manager/orders')
            ->assertOk()
            ->assertJsonMissing(['order_number' => $order->order_number]);

        $branchAllocation = $allocations[0];
        $warehouseAllocation = $allocations[1];

        $this->signInPortal($branchManager)
            ->postJson('/api/store-manager/order-fulfillment-tasks/'.$branchAllocation->id.'/handoff')
            ->assertOk()
            ->assertJsonPath('data.task.status', 'in_transit');

        $this->signInPortal($admin)
            ->postJson('/api/admin/order-fulfillment-tasks/'.$warehouseAllocation->id.'/handoff')
            ->assertOk()
            ->assertJsonPath('data.task.status', 'in_transit');

        $orderPath = '/api/online-manager/orders/'.$order->id;
        $this->signInPortal($onlineManager)
            ->postJson($orderPath.'/ship', ['agreed_shipping_price' => 12])
            ->assertStatus(409);

        $this->signInPortal($onlineManager)
            ->getJson($orderPath)
            ->assertOk()
            ->assertJsonPath('data.order.customer.email', 'fulfillment-customer@example.com')
            ->assertJsonCount(3, 'data.order.items')
            ->assertJsonPath('data.order.shipping_fee', 38.5);

        foreach ([$branchAllocation, $warehouseAllocation] as $allocation) {
            $this->signInPortal($onlineManager)
                ->postJson($orderPath.'/allocations/'.$allocation->id.'/receive')
                ->assertOk()
                ->assertJsonPath('data.allocation.status', 'received');
        }

        $this->signInPortal($onlineManager)
            ->postJson($orderPath.'/ship', ['agreed_shipping_price' => 12])
            ->assertOk()
            ->assertJsonPath('data.order.status', 'shipped')
            ->assertJsonPath('data.parcel_count', 1)
            ->assertJsonPath('data.order.shipping_fee', 38.5);

        $this->signInPortal($onlineManager)
            ->postJson($orderPath.'/ship', ['agreed_shipping_price' => 12])
            ->assertOk()
            ->assertJsonPath('data.parcel_count', 1);

        $this->assertNotNull($order->fresh()->shipped_at);
        $this->signInPortal($customerUser)->getJson('/api/customers/orders/'.$order->id)->assertOk()
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', 12)
            ->assertJsonPath('data.order.shipping.pay_courier_separately', false)
            ->assertJsonPath('data.order.shipping_cost', 38.5)
            ->assertJsonPath('data.order.total_price', 338.5);
    }

    /** #404: the opened order tells the admin and the online manager who did each step and when, from what is already recorded. */
    public function test_the_opened_order_tells_who_did_each_step_and_when(): void
    {
        $admin = $this->createAdmin();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('journey-branch@example.com', 'Bab Touma');
        $onlineManager = $this->createOnlineManager();
        [, $customer] = $this->createCustomer('journey@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createLegacyProduct($branch, 'Journey vase', amount: 0);
        $own = $this->createLegacyProduct($branch, 'Journey tray', amount: 0);
        foreach ([[$product, $branch, 0], [$own, $onlineStore, 0]] as [$item, $store, $quantity]) {
            StoreStockBalance::query()->create(['product_id' => $item->id, 'store_id' => $store->id, 'quantity' => $quantity]);
        }
        $this->travelTo('2026-12-20 08:00:00');
        [$order, [$piece]] = $this->createOrder($customer->id, [
            [$product, $branch, 1, 'location', 'reserved'],
            [$own, $onlineStore, 1, 'location', 'received'],
        ]);
        $path = '/api/online-manager/orders/'.$order->id;
        $steps = fn (User $reader, string $url) => $this->signInPortal($reader)->getJson($url)->assertOk()->json('data.order.journey');

        $this->assertSame(['placed', 'own_stock'], array_column($steps($onlineManager, $path), 'step'));
        $this->signInPortal($admin)->getJson('/api/admin/orders')->assertOk()
            ->assertJsonPath('data.orders.0.items.0.pieces', [['id' => $piece->id, 'source' => ['name' => 'Bab Touma', 'kind' => 'physical'], 'quantity' => 1, 'status' => 'reserved']])
            ->assertJsonMissingPath('data.orders.0.journey');

        $this->travelTo('2026-12-20 09:00:00');
        $this->signInPortal($branchManager)->postJson('/api/store-manager/order-fulfillment-tasks/'.$piece->id.'/handoff')->assertOk();
        $this->travelTo('2026-12-20 10:00:00');
        $this->signInPortal($onlineManager)->postJson($path.'/allocations/'.$piece->id.'/receive')->assertOk();
        $this->travelTo('2026-12-20 11:00:00');
        $this->signInPortal($onlineManager)->postJson($path.'/ship', ['agreed_shipping_price' => 12])->assertOk();
        $this->travelTo('2026-12-21 12:00:00');
        $this->signInPortal($admin)->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => 'completed'])->assertOk();

        $journey = $steps($admin, '/api/admin/orders/'.$order->id);
        $this->assertSame($journey, $steps($onlineManager, $path));
        $this->assertSame([
            ['placed', '2026-12-20T08:00:00.000000Z', null],
            ['handed_off', '2026-12-20T09:00:00.000000Z', $branchManager->id],
            ['received', '2026-12-20T10:00:00.000000Z', $onlineManager->id],
            ['own_stock', null, null],
            ['shipped', '2026-12-20T11:00:00.000000Z', $onlineManager->id],
            ['delivered', '2026-12-21T12:00:00.000000Z', $admin->id],
        ], array_map(fn (array $step): array => [$step['step'], $step['at'], $step['by']['id'] ?? null], $journey));
        $this->assertSame(['Bab Touma', 1], [$journey[1]['place'], $journey[1]['quantity']]);
        $this->assertEquals(12, $journey[4]['amount']);

        // An old order can lack the date or the person of a step. The step is there and says so.
        $piece->update(['handed_off_at' => null, 'handed_off_by_user_id' => null]);
        $order->update(['shipped_by_user_id' => null]);
        $old = collect($steps($admin, '/api/admin/orders/'.$order->id))->keyBy('step');
        $this->assertSame([null, null], [$old['handed_off']['at'], $old['handed_off']['by']]);
        $this->assertNull($old['shipped']['by']);
    }

    public function test_shipping_requires_a_positive_agreed_shipping_price_and_keeps_it_out_of_the_order_total(): void
    {
        [$user, $customer] = $this->createCustomer();
        $online = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore();
        [$order] = $this->createOrder($customer->id, [[$this->createProduct($branch), $branch, 3, 'location', 'received']]);
        $order->shipping()->update(['shipping_fee' => null, 'wrapping_type' => null]);
        $path = "/api/online-manager/orders/{$order->id}";
        $detail = "/api/customers/orders/{$order->id}";

        $this->signInPortal($online);
        $maximum = $this->getJson($path)->assertOk()->json('data.order.max_agreed_shipping_price');
        $this->assertIsNumeric($maximum);
        $overMaximum = number_format($maximum + 0.01, 2, '.', '');
        $this->postJson($path.'/ship')->assertUnprocessable()->assertJsonValidationErrors('agreed_shipping_price');
        foreach ([null, '', 0, -1, '1.001', '1e2', 'abc', $overMaximum] as $price) {
            $this->postJson($path.'/ship', ['agreed_shipping_price' => $price])
                ->assertUnprocessable()->assertJsonValidationErrors('agreed_shipping_price');
        }
        $this->signInPortal($user)->getJson($detail)->assertOk()
            ->assertJsonPath('data.order.status', 'new')
            ->assertJsonPath('data.order.shipping.pay_courier_separately', false)
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', null);

        $this->signInPortal($online);
        foreach ([$maximum, $maximum, '9.99'] as $price) {
            $this->postJson($path.'/ship', ['agreed_shipping_price' => $price])->assertOk()
                ->assertJsonPath('data.order.status', 'shipped')
                ->assertJsonPath('data.order.can_ship', false)
                ->assertJsonPath('data.order.shipping.agreed_shipping_price', (float) $maximum)
                ->assertJsonPath('data.order.total', 300)
                ->assertJsonPath('data.parcel_count', 1);
        }
        $this->signInPortal($user)->getJson($detail)->assertOk()
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', (float) $maximum)
            ->assertJsonPath('data.order.shipping.pay_courier_separately', true)
            ->assertJsonPath('data.order.shipping.shipping_fee', null)
            ->assertJsonPath('data.order.shipping_cost', 0)
            ->assertJsonPath('data.order.total_price', 300);
        $this->signInPortal($this->createAdmin())
            ->postJson("/api/admin/orders/{$order->id}/status", ['status' => 'completed'])->assertOk();
        $this->signInPortal($online)->getJson('/api/online-manager/reports/financial')->assertOk()
            ->assertJsonPath('data.sales_by_channel.online.sales_amount', '300.00');
    }

    public function test_a_customer_sees_the_agreed_shipping_price_only_after_dispatch(): void
    {
        [$user, $customer] = $this->createCustomer();
        [$order] = $this->createOrder($customer->id, []);
        $order->shipping()->update(['shipping_fee' => null, 'agreed_shipping_price' => 12.5]);
        $detail = '/api/customers/orders/'.$order->id;

        $this->signInPortal($user)->getJson($detail)->assertOk()
            ->assertJsonPath('data.order.status', 'new')
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', null)
            ->assertJsonPath('data.order.shipping.pay_courier_separately', false);

        $order->update(['status' => 'shipped', 'shipped_at' => now()]);
        $this->getJson($detail)->assertOk()
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', 12.5)
            ->assertJsonPath('data.order.shipping.pay_courier_separately', true);
    }

    public function test_a_historical_order_with_an_unknown_payment_method_has_labels_in_both_languages(): void
    {
        [$user, $customer] = $this->createCustomer();
        [$order] = $this->createOrder($customer->id, []);
        $order->update(['payment_method' => 'legacy']);
        $this->signInPortal($user)->getJson('/api/customers/orders/'.$order->id)->assertOk()
            ->assertJsonPath('data.order.payment_method', 'legacy')
            ->assertJsonPath('data.order.payment_method_label', 'طريقة دفع غير معروفة')
            ->assertJsonPath('data.order.payment_method_label_en', 'Unknown payment method');
    }

    public function test_status_routes_cannot_bypass_shipping_on_an_unallocated_order(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [$user, $customer] = $this->createCustomer();
        [$order] = $this->createOrder($customer->id, []);
        ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $this->createProduct($branch)->id,
            'count' => 1,
            'sum_price' => 300,
            'product_snapshot' => ['store' => ['id' => $branch->id, 'name' => $branch->name]],
        ]);
        foreach (['admin' => $this->createAdmin(), 'store-manager' => $manager] as $portal => $actor) {
            $this->signInPortal($actor);
            foreach (['shipped', 'completed'] as $status) {
                $this->postJson("/api/{$portal}/orders/{$order->id}/status", ['status' => $status])->assertConflict();
            }
        }
        $this->signInPortal($user)->getJson('/api/customers/orders/'.$order->id)
            ->assertOk()->assertJsonPath('data.order.status', 'new');
    }

    public function test_customer_tracking_starts_preparation_once_on_the_first_source_receipt(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        [$order, [$first, $second]] = $this->createOrder($customer->id, [
            [$this->createProduct($branch, 'Bowl'), $branch, 1, 'location', 'in_transit'],
            [$this->createProduct($branch, 'Tray'), $warehouse, 1, 'location', 'in_transit'],
        ]);
        $tracking = "/api/customers/orders/{$order->id}/tracking";
        $allocations = "/api/online-manager/orders/{$order->id}/allocations";

        $this->signInPortal($customerUser)->getJson($tracking)->assertOk()
            ->assertJsonPath('data.order.status', 'new')
            ->assertJsonPath('data.order.tracking_steps.1.state', 'upcoming')
            ->assertJsonPath('data.order.tracking_steps.1.date', null);

        $this->freezeSecond();
        $receivedAt = now()->toISOString();
        foreach ([$first, $first, $second] as $allocation) {
            $this->signInPortal($onlineManager)->postJson("{$allocations}/{$allocation->id}/receive")
                ->assertOk()->assertJsonPath('data.allocation.status', 'received');
            $this->signInPortal($customerUser)->getJson($tracking)->assertOk()
                ->assertJsonPath('data.order.status', 'processing')
                ->assertJsonPath('data.order.tracking_steps.1.key', 'processing')
                ->assertJsonPath('data.order.tracking_steps.1.label', 'قيد التجهيز')
                ->assertJsonPath('data.order.tracking_steps.1.state', 'current')
                ->assertJsonPath('data.order.tracking_steps.1.date', $receivedAt);
            $this->travel(1)->hour();
        }
    }

    public function test_cancellation_returns_reserved_stock_once_and_late_receipt_credits_online_stock_once(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, $customer] = $this->createCustomer('cancel-fulfillment@example.com');
        [, , $branch] = $this->createStoreManagerWithStore('cancel-source@example.com', 'Bab Sharqi');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $reservedProduct = $this->createLegacyProduct($branch, 'Reserved branch pot', amount: 0);
        $warehouseProduct = $this->createLegacyProduct($branch, 'Reserved warehouse pot', amount: 0);
        $onlineProduct = $this->createLegacyProduct($onlineStore, 'Received online pot', amount: 3);
        $transitProduct = $this->createLegacyProduct($branch, 'Transit branch pot', amount: 0);
        // The legacy online product has no balance rows: its stock is products.amount.
        foreach ([[$reservedProduct, $branch], [$warehouseProduct, $warehouse], [$transitProduct, $branch]] as [$product, $store]) {
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => 0]);
        }
        OnlineWarehouseAllowance::query()->create([
            'product_id' => $warehouseProduct->id,
            'granted_quantity' => 1,
            'consumed_quantity' => 1,
        ]);

        [$order, $allocations] = $this->createOrder($customer->id, [
            [$reservedProduct, $branch, 1, 'location', 'reserved'],
            [$warehouseProduct, $warehouse, 1, 'location', 'reserved'],
            [$onlineProduct, $onlineStore, 1, 'legacy', 'received'],
            [$transitProduct, $branch, 1, 'location', 'in_transit'],
        ]);
        $onlineProduct->update(['amount' => 2]);
        $orderPath = '/api/online-manager/orders/'.$order->id;

        $this->signInPortal($onlineManager)->postJson($orderPath.'/cancel')
            ->assertOk()
            ->assertJsonPath('data.order.status', 'cancelled');
        $this->assertSame(1, (int) StoreStockBalance::query()->where('product_id', $reservedProduct->id)->where('store_id', $branch->id)->value('quantity'));
        $this->assertSame(1, (int) StoreStockBalance::query()->where('product_id', $warehouseProduct->id)->where('store_id', $warehouse->id)->value('quantity'));
        $this->assertSame(0, (int) OnlineWarehouseAllowance::query()->where('product_id', $warehouseProduct->id)->value('consumed_quantity'));
        $this->assertSame(0, (int) StoreStockBalance::query()->where('product_id', $onlineProduct->id)->where('store_id', $onlineStore->id)->value('quantity'));
        $this->assertSame(3, (int) $onlineProduct->fresh()->amount);
        $this->assertSame(0, (int) StoreStockBalance::query()->where('product_id', $transitProduct->id)->where('store_id', $branch->id)->value('quantity'));

        $this->signInPortal($onlineManager)->postJson($orderPath.'/allocations/'.$allocations[3]->id.'/receive')
            ->assertOk()
            ->assertJsonPath('data.allocation.status', 'cancelled_received');
        $this->signInPortal($onlineManager)->postJson($orderPath.'/allocations/'.$allocations[3]->id.'/receive')->assertOk();
        $this->signInPortal($onlineManager)->postJson($orderPath.'/cancel')->assertOk();

        $this->assertSame(1, (int) StoreStockBalance::query()->where('product_id', $transitProduct->id)->where('store_id', $onlineStore->id)->value('quantity'));
        $this->assertSame(3, (int) $onlineProduct->fresh()->amount);
        $this->assertSame('cancelled_at_source', $allocations[0]->fresh()->fulfillment_status);
        $this->assertSame('cancelled_received', $allocations[2]->fresh()->fulfillment_status);
    }

    public function test_online_manager_can_replace_a_reported_shortage_from_a_verified_alternative(): void
    {
        Event::fake([FulfillmentStatusChanged::class]);
        [$sourceManager, , $source] = $this->createStoreManagerWithStore('short-source@example.com', 'Midan');
        [$alternativeManager, , $alternative] = $this->createStoreManagerWithStore('alternative-source@example.com', 'Qanawat');
        $onlineManager = $this->createOnlineManager();
        [, $customer] = $this->createCustomer('replace-fulfillment@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createLegacyProduct($source, 'Replacement pottery', amount: 0);
        foreach ([[$source, 0], [$alternative, 4], [$onlineStore, 0]] as [$store, $quantity]) {
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => $quantity]);
        }
        foreach ([[$source, 1], [$alternative, 2]] as [$store, $sortOrder]) {
            OnlineSourcePreference::query()->create(['store_id' => $store->id, 'enabled' => true, 'sort_order' => $sortOrder]);
            OnlineProductSourcePreference::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'visible' => true]);
        }
        [$order, $allocations] = $this->createOrder($customer->id, [[$product, $source, 2, 'location', 'reserved']]);
        $allocation = $allocations[0];

        $this->signInPortal($sourceManager)->postJson('/api/store-manager/order-fulfillment-tasks/'.$allocation->id.'/shortage', ['note' => 'Only one unit is physically available.'])
            ->assertOk()
            ->assertJsonPath('data.task.status', 'shortage');
        // #404: the stock lists mark the empty place that an open order waits at, and only that one.
        $this->signInPortal($sourceManager)->getJson('/api/store-manager/transfers')->assertOk()->assertJsonPath('data.balances.0.awaited_quantity', 2);
        $admin = $this->createAdmin();
        $awaited = fn (): array => array_filter(array_column($this->signInPortal($admin)->getJson('/api/admin/transfers')->assertOk()->json('data.balances'), 'awaited_quantity', 'store_id'));
        $this->assertSame([$source->id => 2], $awaited());
        $this->signInPortal($alternativeManager)->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonCount(0, 'data.tasks');
        $this->signInPortal($alternativeManager)->postJson('/api/store-manager/order-fulfillment-tasks/'.$allocation->id.'/handoff')
            ->assertNotFound();

        $orderPath = '/api/online-manager/orders/'.$order->id;
        $this->signInPortal($onlineManager)->getJson($orderPath)
            ->assertOk()
            ->assertJsonPath('data.order.items.0.allocations.0.alternatives.0.store_id', $alternative->id);
        $replacementId = $this->signInPortal($onlineManager)->postJson($orderPath.'/allocations/'.$allocation->id.'/replace', ['source_store_id' => $alternative->id])
            ->assertOk()
            ->assertJsonPath('data.allocation.status', 'reserved')
            ->assertJsonPath('data.allocation.source.id', $alternative->id)
            ->json('data.allocation.id');

        $this->assertSame('replaced', $allocation->fresh()->fulfillment_status);
        $this->assertSame([], $awaited(), 'another shop sends the pieces, so nobody waits here');
        // 16.19: the shortage report and the replacement each update the open pages live.
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 2);
        Event::assertDispatched(FulfillmentStatusChanged::class, fn (FulfillmentStatusChanged $event): bool => $event->orderId === $order->id);
        // 16.15: the later assignment notifies the branch it went to, with a link to its task.
        $this->assertSame(
            ['/store/fulfillment-tasks?allocation='.$replacementId],
            SystemNotification::query()->where('audience', 'store-manager')->where('store_id', $alternative->id)->where('type', 'order')->pluck('link')->all(),
        );
        $this->assertSame(2, (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $alternative->id)->value('quantity'));
        // #404: the opened order names who reported the shortage, who chose the other shop, and which.
        $journey = $this->signInPortal($onlineManager)->getJson($orderPath)->assertOk()->json('data.order.journey');
        $this->assertSame([['placed', null], ['shortage', $sourceManager->id], ['replaced', $onlineManager->id]],
            array_map(fn (array $step): array => [$step['step'], $step['by']['id'] ?? null], $journey));
        $this->assertSame(['Midan', 'Qanawat'], [$journey[2]['place'], $journey[2]['to']]);
    }

    public function test_replacement_rejects_an_alternative_reserved_after_the_availability_snapshot(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $source] = $this->createStoreManagerWithStore('reservation-source@example.com', 'Midan');
        [$alternativeManager, , $alternative] = $this->createStoreManagerWithStore('reservation-alt@example.com', 'Qanawat');
        $product = $this->createLegacyProduct($source, 'Reserved replacement vase', amount: 0);

        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $source->id,
            'quantity' => 0,
        ]);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $alternative->id,
            'quantity' => 3,
        ]);

        [$order, $allocations] = $this->createOrder($this->createCustomer('reservation-custody@example.com')[1]->id, [
            [$product, $source, 2, 'location', 'shortage'],
        ]);
        $allocation = $allocations[0];

        $transferId = $this->signInPortal($alternativeManager)
            ->postJson('/api/store-manager/transfers', [
                'to_store_id' => $source->id,
                'product_id' => $product->id,
                'quantity' => 2,
            ])
            ->assertCreated()
            ->json('data.transfer.id');

        $this->signInPortal($alternativeManager)
            ->postJson('/api/store-manager/transfers/'.$transferId.'/ship', [
                'idempotency_key' => 'custody-reservation-conflict',
            ])
            ->assertOk();

        $this->assertSame(3, (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $alternative->id)->value('quantity'));
        $this->assertSame(2, (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $alternative->id)->value('reserved_quantity'));

        OnlineSourcePreference::query()->create(['store_id' => $alternative->id, 'enabled' => true]);
        OnlineProductSourcePreference::query()->create(['product_id' => $product->id, 'store_id' => $alternative->id, 'visible' => true]);
        $this->assertSame([], app(OrderStockAllocator::class)->suggestedAlternativeSources($allocation));

        $staleAllocator = new class($alternative->id) extends OrderStockAllocator
        {
            public function __construct(private readonly int $sourceStoreId) {}

            public function suggestedAlternativeSources(OrderItemAllocation $allocation): array
            {
                return [['store_id' => $this->sourceStoreId, 'stock_type' => 'location', 'available_quantity' => 3]];
            }
        };
        $this->instance(OrderStockAllocator::class, $staleAllocator);

        $this->signInPortal($onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/allocations/'.$allocation->id.'/replace', [
                'source_store_id' => $alternative->id,
            ])
            ->assertStatus(409);

        $this->assertSame(3, (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $alternative->id)->value('quantity'));
        $this->assertSame(2, (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $alternative->id)->value('reserved_quantity'));
        $this->assertSame('shortage', $allocation->fresh()->fulfillment_status);
    }

    public function test_a_row_of_the_list_says_what_its_opened_order_says_and_leaves_the_rest_to_it(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore('row-branch@example.com', 'Rukneddine');
        [, , $other] = $this->createStoreManagerWithStore('row-other@example.com', 'Bab Touma');
        $product = $this->createLegacyProduct($branch, 'Row box', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $other->id, 'quantity' => 3]);
        OnlineSourcePreference::query()->create(['store_id' => $other->id, 'enabled' => true]);
        OnlineProductSourcePreference::query()->create(['product_id' => $product->id, 'store_id' => $other->id, 'visible' => true]);
        [$order] = $this->createOrder($this->createCustomer('row@example.com')[1]->id, [[$product, $branch, 2, 'location', 'shortage']]);

        $this->signInPortal($onlineManager);
        $row = $this->getJson('/api/online-manager/orders')->assertOk()->json('data.orders.0');
        $opened = $this->getJson('/api/online-manager/orders/'.$order->id)->assertOk()->json('data.order');

        // Whatever stands in both says the same, down to the other places that could send the missing pieces.
        $this->assertSame($row, $this->onlyWhatStandsIn($row, $opened));
        $this->assertSame([$other->id], array_column($row['items'][0]['allocations'][0]['alternatives'], 'store_id'));
        $this->assertSame([], array_intersect(array_keys($row), ['refusal_destinations', 'payment_method', 'journey', 'shipped_at']));
        $this->assertArrayNotHasKey('messages', $row['items'][0]['allocations'][0]);
        $this->assertSame([], $opened['items'][0]['allocations'][0]['messages']);
    }

    /** The parts of the second answer that the first one has too. */
    private function onlyWhatStandsIn(array $first, array $second): array
    {
        foreach ($first as $key => $value) {
            $first[$key] = is_array($value) && is_array($second[$key] ?? null) ? $this->onlyWhatStandsIn($value, $second[$key]) : $second[$key] ?? null;
        }

        return $first;
    }

    public function test_a_warehouse_shortage_finds_a_branch_and_uses_its_grant_until_the_piece_is_found(): void
    {
        $admin = $this->createAdmin();
        $onlineManager = $this->createOnlineManager();
        [, $customer] = $this->createCustomer('warehouse-shortage@example.com');
        [, , $branch] = $this->createStoreManagerWithStore('warehouse-shortage-branch@example.com', 'Rukneddine');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createLegacyProduct($branch, 'Warehouse shortage bowl', amount: 0);

        foreach ([[$warehouse, 0], [$branch, 2], [$onlineStore, 0]] as [$store, $quantity]) {
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => $quantity]);
        }
        foreach ([[$warehouse, 1], [$branch, 2]] as [$store, $sortOrder]) {
            OnlineSourcePreference::query()->create(['store_id' => $store->id, 'enabled' => true, 'sort_order' => $sortOrder]);
            OnlineProductSourcePreference::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'visible' => true]);
        }
        OnlineWarehouseAllowance::query()->create([
            'product_id' => $product->id,
            'granted_quantity' => 1,
            'consumed_quantity' => 1,
        ]);
        [$order, $allocations] = $this->createOrder($customer->id, [[$product, $warehouse, 1, 'location', 'reserved']]);
        $allocation = $allocations[0];

        $this->signInPortal($admin)->postJson('/api/admin/order-fulfillment-tasks/'.$allocation->id.'/shortage', ['note' => 'The reserved unit is not on the shelf.'])
            ->assertOk()
            ->assertJsonPath('data.task.status', 'shortage');
        $this->assertSame(1, (int) OnlineWarehouseAllowance::query()->where('product_id', $product->id)->value('consumed_quantity'));

        $orderPath = '/api/online-manager/orders/'.$order->id;
        $this->signInPortal($onlineManager)->getJson($orderPath)
            ->assertOk()
            ->assertJsonPath('data.order.items.0.allocations.0.alternatives.0.store_id', $branch->id)
            ->assertJsonPath('data.order.items.0.allocations.0.alternatives.0.available_quantity', 2);
        $this->signInPortal($onlineManager)->postJson($orderPath.'/allocations/'.$allocation->id.'/replace', ['source_store_id' => $branch->id])
            ->assertOk()
            ->assertJsonPath('data.allocation.source.id', $branch->id);
    }

    public function test_cancelling_after_a_new_grant_returns_the_sold_units_to_the_offer(): void
    {
        $admin = $this->createAdmin();
        $onlineManager = $this->createOnlineManager();
        [, $customer] = $this->createCustomer('regrant-cancel@example.com');
        [, , $branch] = $this->createStoreManagerWithStore();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = $this->createLegacyProduct($branch, 'Warehouse Plate', amount: 1);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $warehouse->id, 'quantity' => 3]);
        OnlineWarehouseAllowance::query()->create(['product_id' => $product->id, 'granted_quantity' => 5, 'consumed_quantity' => 5]);
        [$order] = $this->createOrder($customer->id, [[$product, $warehouse, 5, 'location', 'reserved']]);

        $this->signInPortal($admin)->putJson('/api/admin/warehouse-allowances/'.$product->id, ['quantity' => 3])->assertOk()
            ->assertJsonPath('data.allowance.offered_quantity', 3);
        $this->signInPortal($onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/cancel')->assertOk();

        $this->signInPortal($admin)->getJson('/api/admin/warehouse-allowances')->assertOk()
            ->assertJsonPath('data.products.0.warehouse_quantity', 8)
            ->assertJsonPath('data.products.0.consumed_quantity', 0)
            ->assertJsonPath('data.products.0.offered_quantity', 8);
    }

    /** @return array{Cart, list<OrderItemAllocation>} */
    private function createOrder(int $customerId, array $lines): array
    {
        $order = Cart::query()->create([
            'customer_id' => $customerId,
            'status' => 'new',
            'order_number' => 'DA-1042',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 300,
            'total_price_after_coupon' => 300,
        ]);
        Shipping::query()->create([
            'cart_id' => $order->id,
            'recipient_name' => 'Rama Ali',
            'recipient_phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => 38.5,
        ]);

        $allocations = [];
        foreach ($lines as [$product, $source, $quantity, $stockType, $status]) {
            $productCart = ProductCart::query()->create([
                'cart_id' => $order->id,
                'product_id' => $product->id,
                'count' => $quantity,
                'sum_price' => $quantity * 100,
                'product_snapshot' => [
                    'name' => $product->name,
                    'store' => ['id' => $source->id, 'name' => $source->name],
                ],
            ]);
            $allocations[] = OrderItemAllocation::query()->create([
                'product_cart_id' => $productCart->id,
                'store_id' => $source->id,
                'quantity' => $quantity,
                'stock_type' => $stockType,
                'fulfillment_status' => $status,
            ]);
        }

        return [$order, $allocations];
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
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

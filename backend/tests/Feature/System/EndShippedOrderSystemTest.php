<?php

namespace Tests\Feature\System;

use App\Events\FulfillmentStatusChanged;
use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** #297: the online manager (and the Admin, delivery only) ends a shipped order. */
class EndShippedOrderSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $onlineManager;

    private Store $onlineStore;

    private Store $branch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->onlineManager = $this->createOnlineManager();
        $this->onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [, , $this->branch] = $this->createStoreManagerWithStore('branch@example.com', 'Bab Touma');
    }

    public function test_the_online_manager_delivers_a_shipped_order_once_and_the_order_records_who_and_when(): void
    {
        $order = $this->shippedOrder();
        Event::fake([FulfillmentStatusChanged::class]);
        $this->travel(2)->hours();

        $delivered = $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/deliver')
            ->assertOk()
            ->assertJsonPath('data.order.status', 'completed')
            ->assertJsonPath('data.order.delivered_by.id', $this->onlineManager->id)
            ->assertJsonPath('data.order.delivered_by.name', 'Online Manager')
            ->assertJsonPath('data.order.can_deliver', false)
            ->assertJsonPath('data.order.can_refuse', false)
            ->assertJsonPath('data.order.refusal', null);

        $fresh = $order->fresh();
        $this->assertSame($this->onlineManager->id, (int) $fresh->delivered_by_user_id);
        $this->assertTrue($fresh->completed_at->equalTo(now()->startOfSecond()));
        $this->assertSame($fresh->completed_at->toJSON(), $delivered->json('data.order.delivered_at'));
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 1);

        // A second click (another tab) cannot move the delivery date.
        $this->travel(1)->days();
        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/deliver')
            ->assertStatus(409);
        $this->assertTrue($order->fresh()->completed_at->equalTo($fresh->completed_at));
    }

    public function test_only_a_shipped_order_can_be_delivered(): void
    {
        $order = $this->createOrder('received');
        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/deliver')
            ->assertStatus(409);
        $this->assertSame('new', $order->fresh()->status);

        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/cancel')->assertOk();
        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/deliver')
            ->assertStatus(409);
        $this->assertSame('cancelled', $order->fresh()->status);
        $this->assertNull($order->fresh()->delivered_by_user_id);
    }

    public function test_the_admin_records_delivery_of_a_shipped_online_order_with_the_same_rule(): void
    {
        $admin = $this->createAdmin();
        $order = $this->shippedOrder();
        Event::fake([FulfillmentStatusChanged::class]);

        $this->signInPortal($admin)->getJson('/api/admin/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.can_deliver', true)
            ->assertJsonPath('data.order.delivered_at', null)
            ->assertJsonPath('data.order.delivered_by', null);

        $this->signInPortal($admin)
            ->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => 'completed'])
            ->assertOk()
            ->assertJsonPath('data.order.status', 'completed')
            ->assertJsonPath('data.order.can_deliver', false)
            ->assertJsonPath('data.order.delivered_by.id', $admin->id)
            ->assertJsonPath('data.order.delivered_by.name', 'Admin User');
        $this->assertSame($admin->id, (int) $order->fresh()->delivered_by_user_id);
        $this->assertNotNull($order->fresh()->completed_at);
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 1);

        // Delivered once: a repeated «تم التسليم» is refused, as for the online manager.
        $this->signInPortal($admin)
            ->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => 'completed'])
            ->assertStatus(409);
        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/deliver')
            ->assertStatus(409);
        $this->assertSame($admin->id, (int) $order->fresh()->delivered_by_user_id);
    }

    public function test_the_admin_cannot_record_a_refusal(): void
    {
        $admin = $this->createAdmin();
        $order = $this->shippedOrder();

        $this->signInPortal($admin)
            ->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => 'refused'])
            ->assertStatus(409);
        $this->assertSame('shipped', $order->fresh()->status);

        // Nor on a legacy branch order outside the online workflow.
        $legacy = $this->createOrder('received');
        $legacy->productCarts()->each(fn (ProductCart $line) => $line->allocations()->delete());
        $legacy->update(['status' => 'shipped']);
        $this->signInPortal($admin)
            ->postJson('/api/admin/orders/'.$legacy->id.'/status', ['status' => 'refused'])
            ->assertStatus(409);
        $this->assertSame('shipped', $legacy->fresh()->status);
    }

    private function shippedOrder(): Cart
    {
        $order = $this->createOrder('received');
        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/ship')
            ->assertOk()
            ->assertJsonPath('data.order.status', 'shipped');

        return $order->fresh();
    }

    /** One line of 2 units sourced from the online store's own stock. */
    private function createOrder(string $allocationStatus): Cart
    {
        [, $customer] = $this->createCustomer('refusal-customer'.Cart::query()->count().'@example.com');
        $product = $this->createLegacyProduct($this->branch, 'Refusal Vase', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $this->onlineStore->id, 'quantity' => 5]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'new',
            'order_number' => 'DA-297-'.(Cart::query()->count() + 1),
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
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
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => ['name' => $product->name, 'store' => ['id' => $this->onlineStore->id, 'name' => $this->onlineStore->name]],
        ]);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id,
            'store_id' => $this->onlineStore->id,
            'quantity' => 2,
            'stock_type' => 'location',
            'fulfillment_status' => $allocationStatus,
        ]);

        return $order;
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

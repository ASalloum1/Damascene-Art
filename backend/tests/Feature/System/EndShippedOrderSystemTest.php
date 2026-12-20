<?php

namespace Tests\Feature\System;

use App\Events\FulfillmentStatusChanged;
use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\User;
use App\Services\online\OnlineOrderFulfillmentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Testing\TestResponse;
use Mockery;
use RuntimeException;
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

    private User $branchManager;

    protected function setUp(): void
    {
        parent::setUp();
        $this->onlineManager = $this->createOnlineManager();
        $this->onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [$this->branchManager, , $this->branch] = $this->createStoreManagerWithStore('branch@example.com', 'Bab Touma');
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

    public function test_the_online_manager_refuses_a_shipped_order_to_a_branch_without_moving_stock(): void
    {
        $admin = $this->createAdmin();
        $order = $this->shippedOrder();
        $stock = $this->stockSnapshot();
        $notifications = DB::table('system_notifications')->count();
        $this->travel(3)->hours();

        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/refuse', [
                'reason' => 'no_defect',
                'note' => '  الزبون غيّر رأيه  ',
                'destination_store_id' => $this->branch->id,
            ])
            ->assertOk()
            ->assertJsonPath('data.order.status', 'refused')
            ->assertJsonPath('data.order.can_deliver', false)
            ->assertJsonPath('data.order.can_refuse', false)
            ->assertJsonPath('data.order.delivered_at', null)
            ->assertJsonPath('data.order.refusal.reason', 'no_defect')
            ->assertJsonPath('data.order.refusal.note', 'الزبون غيّر رأيه')
            ->assertJsonPath('data.order.refusal.destination', ['store_id' => $this->branch->id, 'name' => 'Bab Touma', 'kind' => 'physical'])
            ->assertJsonPath('data.order.refusal.refused_by', ['id' => $this->onlineManager->id, 'name' => 'Online Manager'])
            ->assertJsonPath('data.order.refusal.received_at', null)
            ->assertJsonPath('data.order.refusal.received_by', null);

        $fresh = $order->fresh();
        $this->assertSame('refused', $fresh->status);
        $this->assertTrue($fresh->refused_at->equalTo(now()->startOfSecond()));
        $this->assertTrue($fresh->refusal->refused_at->equalTo($fresh->refused_at));
        // Stock moves only when the parcel is received and inspected (#302).
        $this->assertSame($stock, $this->stockSnapshot());
        // #194: the chosen branch's manager hears of the parcel coming back; no one else does.
        $this->assertSame($notifications + 1, DB::table('system_notifications')->count());
        $notice = SystemNotification::query()->latest('id')->firstOrFail();
        $this->assertSame(['store-manager', $this->branch->id, null, 'order', false], [
            $notice->audience, (int) $notice->store_id, $notice->user_id, $notice->type, (bool) $notice->is_read,
        ]);
        $this->assertSame('/store/returns?section=parcels&open='.$fresh->refusal->id, $notice->link);
        $this->assertStringContainsString($fresh->order_number, $notice->title);
        $this->signInPortal($this->branchManager)->getJson('/api/store-manager/notifications')
            ->assertOk()
            ->assertJsonFragment(['link' => '/store/returns?section=parcels&open='.$fresh->refusal->id]);

        $this->signInPortal($admin)->getJson('/api/admin/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.status', 'refused')
            ->assertJsonPath('data.order.status_label', 'مرفوض عند الاستلام')
            ->assertJsonPath('data.order.can_deliver', false)
            ->assertJsonPath('data.order.refusal.reason', 'no_defect')
            ->assertJsonPath('data.order.refusal.destination.name', 'Bab Touma');

        $this->signInPortal($order->customer->user)->getJson('/api/customers/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.status', 'refused')
            ->assertJsonPath('data.order.tracking_steps.3.key', 'refused')
            ->assertJsonPath('data.order.tracking_steps.3.state', 'current')
            ->assertJsonMissingPath('data.order.refusal');
    }

    public function test_the_customer_sees_the_courier_price_only_for_a_refusal_without_a_defect(): void
    {
        foreach (['defect' => null, 'no_defect' => 12.50] as $reason => $price) {
            $order = $this->createOrder('received');
            $order->shipping()->update(['shipping_fee' => null]);
            $this->signInPortal($this->onlineManager)
                ->postJson("/api/online-manager/orders/{$order->id}/ship", ['agreed_shipping_price' => 12.50])
                ->assertOk();
            $this->refuse($order, ['reason' => $reason, 'destination_store_id' => $this->onlineStore->id])
                ->assertOk()
                ->assertJsonPath('data.order.shipping.agreed_shipping_price', 12.5);

            $this->signInPortal($order->customer->user);
            $orders = '/api/customers/orders';
            foreach ([$orders => 'orders.0', "$orders/{$order->id}" => 'order', "$orders/{$order->id}/tracking" => 'order'] as $url => $key) {
                $this->getJson($url)->assertOk()
                    ->assertJsonPath("data.$key.status", 'refused')
                    ->assertJsonPath("data.$key.shipping.agreed_shipping_price", $price)
                    ->assertJsonPath("data.$key.shipping.pay_courier_separately", $price !== null)
                    ->assertJsonPath("data.$key.total_price", 200)
                    ->assertJsonMissingPath("data.$key.refusal");
            }
        }
    }

    public function test_a_refused_order_can_never_be_cancelled_delivered_or_refused_again(): void
    {
        $order = $this->shippedOrder();
        $this->refuse($order, ['reason' => 'defect', 'destination_store_id' => $this->onlineStore->id])->assertOk()
            ->assertJsonPath('data.order.refusal.note', null)
            ->assertJsonPath('data.order.refusal.destination.kind', 'online');
        $stock = $this->stockSnapshot();

        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/cancel')->assertStatus(409);
        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/deliver')->assertStatus(409);
        $this->signInPortal($this->createAdmin())->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => 'completed'])->assertStatus(409);
        $this->refuse($order, ['reason' => 'no_defect', 'destination_store_id' => $this->branch->id])->assertStatus(409);

        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.status', 'refused')
            ->assertJsonPath('data.order.can_cancel', false)
            ->assertJsonPath('data.order.can_ship', false)
            ->assertJsonPath('data.order.refusal.reason', 'defect');
        $this->assertSame($stock, $this->stockSnapshot());
    }

    public function test_a_parcel_coming_back_to_the_online_store_notifies_no_branch(): void
    {
        [, , $otherBranch] = $this->createStoreManagerWithStore('other-branch@example.com', 'Midan');
        $toOnline = $this->shippedOrder();
        $toBranch = $this->shippedOrder();
        $notifications = DB::table('system_notifications')->count();

        $this->refuse($toOnline, ['reason' => 'defect', 'destination_store_id' => $this->onlineStore->id])->assertOk();
        $this->assertSame($notifications, DB::table('system_notifications')->count());

        // A parcel sent to one branch reaches that branch's manager only.
        $this->refuse($toBranch, ['reason' => 'no_defect', 'destination_store_id' => $this->branch->id])->assertOk();
        $this->assertSame($notifications + 1, DB::table('system_notifications')->count());
        $this->assertSame(0, SystemNotification::query()->where('store_id', $otherBranch->id)->count());
        $this->assertSame(0, SystemNotification::query()->where('store_id', $this->onlineStore->id)->count());
        // ADR 0039: the order number sits in an LTR isolate inside the Arabic text.
        $number = "\u{2066}".$toBranch->fresh()->order_number."\u{2069}";
        $notification = SystemNotification::query()->where('store_id', $this->branch->id)->sole();
        $this->assertSame('طرد مرفوض عند الاستلام '.$number, $notification->title);
        $this->assertStringContainsString('رفض الزبون الطلب '.$number.' عند الاستلام', $notification->description);
        $this->signInPortal($this->branchManager)->getJson('/api/store-manager/notifications')->assertOk()
            ->assertJsonPath('data.notifications.0.translation', [
                'key' => 'refused_parcel',
                'order_number' => $toBranch->fresh()->order_number,
            ]);
    }

    public function test_only_a_shipped_order_can_be_refused(): void
    {
        $new = $this->createOrder('received');
        $this->refuse($new, ['reason' => 'defect', 'destination_store_id' => $this->branch->id])->assertStatus(409);

        $delivered = $this->shippedOrder();
        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$delivered->id.'/deliver')->assertOk();
        $this->refuse($delivered, ['reason' => 'defect', 'destination_store_id' => $this->branch->id])->assertStatus(409);

        $cancelled = $this->createOrder('received');
        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$cancelled->id.'/cancel')->assertOk();
        $this->refuse($cancelled, ['reason' => 'defect', 'destination_store_id' => $this->branch->id])->assertStatus(409);

        $this->assertSame(['new', 'completed', 'cancelled'], [$new->fresh()->status, $delivered->fresh()->status, $cancelled->fresh()->status]);
        $this->assertDatabaseCount('order_refusals', 0);
    }

    public function test_a_refusal_needs_a_reason_and_a_return_destination_that_is_the_online_store_or_an_active_branch(): void
    {
        $order = $this->shippedOrder();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        [, , $closed] = $this->createStoreManagerWithStore('closed@example.com', 'Closed Branch');
        $closed->update(['status' => 'disabled']);

        $this->refuse($order, [])->assertStatus(422)->assertJsonValidationErrors(['reason', 'destination_store_id']);
        $this->refuse($order, ['reason' => 'clear', 'destination_store_id' => $this->branch->id])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->refuse($order, ['reason' => 'defect', 'destination_store_id' => $this->branch->id, 'note' => str_repeat('a', 1001)])
            ->assertStatus(422)->assertJsonValidationErrors('note');
        foreach ([$warehouse->id, $closed->id, (int) Store::query()->max('id') + 1] as $storeId) {
            $this->refuse($order, ['reason' => 'defect', 'destination_store_id' => $storeId])
                ->assertStatus(422)->assertJsonValidationErrors('destination_store_id');
        }
        $this->assertSame('shipped', $order->fresh()->status);

        $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.can_refuse', true)
            ->assertJsonPath('data.order.refusal_destinations', [
                ['store_id' => $this->onlineStore->id, 'name' => $this->onlineStore->name, 'kind' => 'online'],
                ['store_id' => $this->branch->id, 'name' => 'Bab Touma', 'kind' => 'physical'],
            ]);
    }

    public function test_a_missing_order_answers_not_found_to_delivery_and_refusal(): void
    {
        $missing = (int) Cart::query()->max('id') + 1;
        Log::spy();

        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$missing.'/deliver')
            ->assertNotFound()->assertExactJson(['message' => 'Resource not found.']);
        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$missing.'/refuse', ['reason' => 'defect', 'destination_store_id' => $this->branch->id])
            ->assertNotFound()->assertExactJson(['message' => 'Resource not found.']);
        Log::shouldNotHaveReceived('error');
    }

    public function test_a_failed_delivery_logs_the_action_with_the_order_and_user_ids_only(): void
    {
        $order = $this->shippedOrder();
        $service = Mockery::mock(OnlineOrderFulfillmentService::class);
        $service->shouldReceive('deliverOrder')->once()->andThrow(new RuntimeException('SECRET_MARKER'));
        $this->app->instance(OnlineOrderFulfillmentService::class, $service);
        Log::spy();

        $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/deliver')->assertStatus(500);

        Log::shouldHaveReceived('error')->once()->withArgs(fn (string $message, array $context): bool => $message === 'OnlineManagers\\PortalController.deliverOrder'
            && $context['order_id'] === $order->id
            && $context['user_id'] === $this->onlineManager->id
            && ! str_contains(json_encode($context), 'SECRET_MARKER'));
    }

    private function refuse(Cart $order, array $body): TestResponse
    {
        return $this->signInPortal($this->onlineManager)->postJson('/api/online-manager/orders/'.$order->id.'/refuse', $body);
    }

    /** @return array<string, int> */
    private function stockSnapshot(): array
    {
        return StoreStockBalance::query()->orderBy('id')->get()
            ->mapWithKeys(fn (StoreStockBalance $row): array => [$row->product_id.'@'.$row->store_id => (int) $row->quantity])
            ->merge(Product::query()->orderBy('id')->pluck('amount', 'id')->mapWithKeys(fn ($amount, $id): array => ['product-'.$id => (int) $amount]))
            ->all();
    }

    private function shippedOrder(): Cart
    {
        $order = $this->createOrder('received');
        $this->signInPortal($this->onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/ship', ['agreed_shipping_price' => 12.50])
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

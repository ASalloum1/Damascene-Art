<?php

namespace Tests\Feature\Messaging;

use App\Events\FulfillmentStatusChanged;
use App\Models\Cart;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #243, owner decision 16.19: a fulfillment status change is announced on each authorized staff
 * member's private `fulfillment-status.{channelKey}` channel, so the branch task cards, the Admin
 * warehouse view and the online order page update without a manual refresh (ADR 0015).
 */
class FulfillmentStatusBroadcastTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('broadcasting.default', 'reverb');
        config()->set('broadcasting.connections.reverb.key', 'test-reverb-key');
        config()->set('broadcasting.connections.reverb.secret', 'test-reverb-secret');
        config()->set('broadcasting.connections.reverb.app_id', 'test-reverb-app');
        Broadcast::forgetDrivers();
        require base_path('routes/channels.php');
    }

    public function test_each_status_change_from_each_page_announces_its_order_by_id_only(): void
    {
        Event::fake([FulfillmentStatusChanged::class]);
        $fixture = $this->fulfillmentFixture();
        $order = $fixture['order'];
        $orderPath = '/api/online-manager/orders/'.$order->id;
        $announced = fn (): int => Event::dispatched(FulfillmentStatusChanged::class, fn (FulfillmentStatusChanged $event): bool => $event->orderId === $order->id)->count();

        // Branch task card: hand-off.
        $this->signInPortal($fixture['branch']);
        $this->postJson('/api/store-manager/order-fulfillment-tasks/'.$fixture['branchTask']->id.'/handoff')->assertOk();
        $this->assertSame(1, $announced());

        // Admin warehouse view: shortage.
        $this->signInPortal($fixture['admin']);
        $this->postJson('/api/admin/order-fulfillment-tasks/'.$fixture['warehouseTask']->id.'/shortage', ['note' => 'Not on the shelf.'])->assertOk();
        $this->assertSame(2, $announced());

        // Online order page: receipt, then cancelling the order.
        $this->signInPortal($fixture['online']);
        $this->postJson($orderPath.'/allocations/'.$fixture['branchTask']->id.'/receive')->assertOk();
        $this->assertSame(3, $announced());
        $this->postJson($orderPath.'/cancel')->assertOk();
        $this->assertSame(4, $announced());

        // Shipping an order whose every piece arrived.
        $shipped = $this->createOrder($fixture['customerId'], 'DA-1044', [[$fixture['onlineProduct'], $fixture['onlineStore'], 'received']]);
        $ship = '/api/online-manager/orders/'.$shipped['order']->id.'/ship';
        $this->postJson($ship, ['agreed_shipping_price' => '9999.99'])->assertOk()
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', 9999.99);
        $this->postJson($ship, ['agreed_shipping_price' => '0.01'])->assertOk()
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', 9999.99);
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 5);
        Event::assertDispatched(FulfillmentStatusChanged::class, fn (FulfillmentStatusChanged $event): bool => $event->orderId === $shipped['order']->id);

        // A refused action changes nothing and announces nothing.
        $this->postJson($orderPath.'/ship', ['agreed_shipping_price' => 12])->assertStatus(409);
        $this->assertSame(4, $announced());

        $event = new FulfillmentStatusChanged($order->id);
        $this->assertSame('fulfillment.status.changed', $event->broadcastAs());
        $this->assertSame(['order_id' => $order->id], $event->broadcastWith());
    }

    public function test_the_announcement_reaches_only_staff_who_follow_a_task_on_the_order(): void
    {
        $fixture = $this->fulfillmentFixture();
        $keys = [];
        foreach (['admin', 'online', 'branch', 'otherBranch'] as $who) {
            $this->signInPortal($fixture[$who]);
            $keys[$who] = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
            $this->assertNotSame('', $keys[$who]);
        }

        $channels = fn (): array => collect((new FulfillmentStatusChanged($fixture['order']->id))->broadcastOn())
            ->map(fn ($channel): string => $channel->name)
            ->all();

        $this->assertContains('private-fulfillment-status.'.$keys['admin'], $channels());
        $this->assertContains('private-fulfillment-status.'.$keys['online'], $channels());
        $this->assertContains('private-fulfillment-status.'.$keys['branch'], $channels());
        $this->assertNotContains('private-fulfillment-status.'.$keys['otherBranch'], $channels());
        $this->assertCount(3, $channels());

        // A disabled branch manager's session no longer receives it.
        $fixture['branch']->forceFill(['status' => 'disabled'])->save();
        $this->assertNotContains('private-fulfillment-status.'.$keys['branch'], $channels());
    }

    public function test_only_fulfillment_staff_authorize_the_channel_and_only_with_their_own_key(): void
    {
        $fixture = $this->fulfillmentFixture();

        $this->signInPortal($fixture['otherBranch']);
        $otherKey = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');

        foreach (['admin', 'online', 'branch', 'otherBranch'] as $who) {
            $this->signInPortal($fixture[$who]);
            $key = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
            $this->postJson('/api/staff/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => 'private-fulfillment-status.'.$key,
            ])->assertOk()->assertJsonStructure(['auth']);

            if ($who !== 'otherBranch') {
                $this->postJson('/api/staff/broadcasting/auth', [
                    'socket_id' => '1234.5678',
                    'channel_name' => 'private-fulfillment-status.'.$otherKey,
                ])->assertForbidden();
            }
        }

        // A branch manager without a store follows no fulfillment tasks.
        $storeless = $this->createStaffUser('store-manager', 'storeless@example.com', '0999000066');
        StoreManager::query()->create(['user_id' => $storeless->id, 'status' => 'active']);
        $this->signInPortal($storeless);
        $storelessKey = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-fulfillment-status.'.$storelessKey,
        ])->assertForbidden();

        // Customers cannot reach the staff channel.
        $this->signInPortal($fixture['customer']);
        $customerKey = (string) $this->getJson('/api/customers/me')->json('data.user.broadcast_channel_key');
        $this->postJson('/api/customers/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-fulfillment-status.'.$customerKey,
        ])->assertForbidden();
    }

    public function test_a_failed_announcement_keeps_the_status_change(): void
    {
        $fixture = $this->fulfillmentFixture();
        $this->partialMock(BroadcastChannelGrantService::class, function ($mock): void {
            $mock->shouldReceive('fulfillmentStatusChannels')->andThrow(new RuntimeException('Reverb is unavailable.'));
        });
        Log::spy();

        $this->signInPortal($fixture['branch']);
        $this->postJson('/api/store-manager/order-fulfillment-tasks/'.$fixture['branchTask']->id.'/handoff')
            ->assertOk()
            ->assertJsonPath('data.task.status', 'in_transit');

        $this->assertSame('in_transit', $fixture['branchTask']->fresh()->fulfillment_status);
        Log::shouldHaveReceived('error')
            ->withArgs(fn (string $message, array $context): bool => str_contains($message, 'announceStatus')
                && $context['order_id'] === $fixture['order']->id)
            ->once();
    }

    /**
     * An order with a task at branch A and one at the warehouse; branch B has no task on it.
     *
     * @return array<string, mixed>
     */
    private function fulfillmentFixture(): array
    {
        [$customerUser, $customer] = $this->createCustomer('status-customer@example.com');
        $admin = $this->createAdmin('status-admin@example.com');
        $online = $this->createOnlineManager();
        [$branch, , $branchStore] = $this->createStoreManagerWithStore('status-branch-a@example.com', 'Branch A');
        [$otherBranch] = $this->createStoreManagerWithStore('status-branch-b@example.com', 'Branch B');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $branchProduct = $this->createLegacyProduct($branchStore, 'Status Bowl', amount: 0);
        $warehouseProduct = $this->createLegacyProduct($branchStore, 'Status Plate', amount: 0);
        $onlineProduct = $this->createLegacyProduct($branchStore, 'Status Tray', amount: 0);
        foreach ([[$branchProduct, $branchStore], [$warehouseProduct, $warehouse], [$onlineProduct, $onlineStore]] as [$product, $store]) {
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => 0]);
        }
        OnlineWarehouseAllowance::query()->create(['product_id' => $warehouseProduct->id, 'granted_quantity' => 1, 'consumed_quantity' => 1]);

        $created = $this->createOrder($customer->id, 'DA-1043', [
            [$branchProduct, $branchStore, 'reserved'],
            [$warehouseProduct, $warehouse, 'reserved'],
        ]);

        return [
            'admin' => $admin,
            'online' => $online,
            'branch' => $branch,
            'otherBranch' => $otherBranch,
            'customer' => $customerUser,
            'customerId' => $customer->id,
            'order' => $created['order'],
            'branchTask' => $created['tasks'][0],
            'warehouseTask' => $created['tasks'][1],
            'onlineProduct' => $onlineProduct,
            'onlineStore' => $onlineStore,
        ];
    }

    /** @return array{order: Cart, tasks: list<OrderItemAllocation>} */
    private function createOrder(int $customerId, string $number, array $lines): array
    {
        $order = Cart::query()->create([
            'customer_id' => $customerId,
            'status' => 'new',
            'order_number' => $number,
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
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

        $tasks = [];
        foreach ($lines as [$product, $source, $status]) {
            $line = ProductCart::query()->create([
                'cart_id' => $order->id,
                'product_id' => $product->id,
                'count' => 1,
                'sum_price' => 120,
                'product_snapshot' => ['name' => $product->name, 'store' => ['id' => $source->id, 'name' => $source->name]],
            ]);
            $tasks[] = OrderItemAllocation::query()->create([
                'product_cart_id' => $line->id,
                'store_id' => $source->id,
                'quantity' => 1,
                'stock_type' => 'location',
                'fulfillment_status' => $status,
            ]);
        }

        return ['order' => $order, 'tasks' => $tasks];
    }

    private function createOnlineManager(): User
    {
        $user = $this->createStaffUser('online-manager', 'status-online@example.com', '0999000077');
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $manager->id]);

        return $user;
    }

    private function createStaffUser(string $type, string $email, string $phone): User
    {
        return User::query()->create([
            'first_name' => 'Status',
            'last_name' => 'Staff',
            'phone' => $phone,
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => $type,
            'status' => 'active',
        ]);
    }
}

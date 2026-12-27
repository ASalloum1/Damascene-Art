<?php

namespace Tests\Feature\Messaging;

use App\Events\FulfillmentMessageSent;
use App\Models\Cart;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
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
 * #243: a fulfillment task message is announced on each authorized staff member's private
 * `fulfillment-messages.{channelKey}` channel, so open fulfillment threads update like internal
 * and support conversations do (ADR 0015).
 */
class FulfillmentMessageBroadcastTest extends TestCase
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

    public function test_a_message_from_each_writer_announces_its_task_without_its_text(): void
    {
        Event::fake([FulfillmentMessageSent::class]);
        $fixture = $this->fulfillmentFixture();
        $allocation = $fixture['allocation'];

        $this->signInPortal($fixture['admin']);
        $fromMessages = $this->postJson('/api/staff/fulfillment-messages/'.$allocation->id.'/messages', ['body' => 'Admin checks the bowl'])
            ->assertCreated()
            ->json('data.message.id');

        $this->signInPortal($fixture['branch']);
        $fromTaskCard = $this->postJson('/api/store-manager/order-fulfillment-tasks/'.$allocation->id.'/messages', ['body' => 'Branch packed it'])
            ->assertCreated()
            ->json('data.message_item.id');

        $this->signInPortal($fixture['online']);
        $fromOrder = $this->postJson('/api/online-manager/orders/'.$fixture['order']->id.'/allocations/'.$allocation->id.'/messages', ['body' => 'Online received it'])
            ->assertSuccessful()
            ->json('data.message_item.id');

        foreach ([$fromMessages, $fromTaskCard, $fromOrder] as $messageId) {
            Event::assertDispatched(FulfillmentMessageSent::class, fn (FulfillmentMessageSent $event): bool => $event->allocationId === $allocation->id
                && $event->messageId === (int) $messageId);
        }
        Event::assertDispatchedTimes(FulfillmentMessageSent::class, 3);

        $event = new FulfillmentMessageSent($allocation->id, (int) $fromMessages);
        $this->assertSame('fulfillment.message.sent', $event->broadcastAs());
        $this->assertSame(['allocation_id' => $allocation->id, 'message_id' => (int) $fromMessages], $event->broadcastWith());
    }

    public function test_a_message_may_be_as_long_on_the_order_as_on_the_messages_page(): void
    {
        Event::fake([FulfillmentMessageSent::class]);
        $fixture = $this->fulfillmentFixture();
        $task = $fixture['allocation']->id;
        foreach ([
            '/api/staff/fulfillment-messages/'.$task.'/messages' => 'admin',
            '/api/store-manager/order-fulfillment-tasks/'.$task.'/messages' => 'branch',
            '/api/online-manager/orders/'.$fixture['order']->id.'/allocations/'.$task.'/messages' => 'online',
        ] as $address => $who) {
            $this->signInPortal($fixture[$who]);
            $this->postJson($address, ['body' => str_repeat('م', 5000)])->assertSuccessful();
            $this->postJson($address, ['body' => str_repeat('م', 5001)])->assertUnprocessable()->assertJsonValidationErrors('body');
        }
    }

    public function test_the_announcement_reaches_only_staff_who_can_open_the_task(): void
    {
        $fixture = $this->fulfillmentFixture();
        $keys = [];
        foreach (['admin', 'online', 'branch', 'otherBranch'] as $who) {
            $this->signInPortal($fixture[$who]);
            $keys[$who] = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
            $this->assertNotSame('', $keys[$who]);
        }

        $channels = collect((new FulfillmentMessageSent($fixture['allocation']->id, 1))->broadcastOn())
            ->map(fn ($channel): string => $channel->name)
            ->all();

        $this->assertContains('private-fulfillment-messages.'.$keys['admin'], $channels);
        $this->assertContains('private-fulfillment-messages.'.$keys['online'], $channels);
        $this->assertContains('private-fulfillment-messages.'.$keys['branch'], $channels);
        $this->assertNotContains('private-fulfillment-messages.'.$keys['otherBranch'], $channels);
        $this->assertCount(3, $channels);

        // A disabled branch manager's session no longer receives the announcement.
        $fixture['branch']->forceFill(['status' => 'disabled'])->save();
        $channels = collect((new FulfillmentMessageSent($fixture['allocation']->id, 1))->broadcastOn())
            ->map(fn ($channel): string => $channel->name)
            ->all();
        $this->assertNotContains('private-fulfillment-messages.'.$keys['branch'], $channels);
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
                'channel_name' => 'private-fulfillment-messages.'.$key,
            ])->assertOk()->assertJsonStructure(['auth']);

            if ($who !== 'otherBranch') {
                $this->postJson('/api/staff/broadcasting/auth', [
                    'socket_id' => '1234.5678',
                    'channel_name' => 'private-fulfillment-messages.'.$otherKey,
                ])->assertForbidden();
            }
        }

        // A branch manager without a store has no fulfillment tasks, so no channel either.
        $storeless = $this->createStorelessManager();
        $this->signInPortal($storeless);
        $storelessKey = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-fulfillment-messages.'.$storelessKey,
        ])->assertForbidden();

        // Customers cannot reach the staff channel.
        $this->signInPortal($fixture['customer']);
        $customerKey = (string) $this->getJson('/api/customers/me')->json('data.user.broadcast_channel_key');
        $this->postJson('/api/customers/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-fulfillment-messages.'.$customerKey,
        ])->assertForbidden();
    }

    public function test_a_failed_announcement_keeps_the_saved_message(): void
    {
        $fixture = $this->fulfillmentFixture();
        $this->partialMock(BroadcastChannelGrantService::class, function ($mock): void {
            $mock->shouldReceive('fulfillmentMessageChannels')->andThrow(new RuntimeException('Reverb is unavailable.'));
        });
        Log::spy();

        $this->signInPortal($fixture['admin']);
        $this->postJson('/api/staff/fulfillment-messages/'.$fixture['allocation']->id.'/messages', ['body' => 'Saved even when Reverb is down'])
            ->assertCreated();

        $this->assertTrue(OrderFulfillmentMessage::query()->where('body', 'Saved even when Reverb is down')->exists());
        Log::shouldHaveReceived('error')
            ->withArgs(fn (string $message, array $context): bool => str_contains($message, 'FulfillmentMessageService.announce')
                && $context['allocation_id'] === $fixture['allocation']->id)
            ->once();
    }

    /**
     * An order with one task at branch A; branch B has no task on it.
     *
     * @return array{admin: User, online: User, branch: User, otherBranch: User, customer: User, order: Cart, allocation: OrderItemAllocation}
     */
    private function fulfillmentFixture(): array
    {
        [$customerUser, $customer] = $this->createCustomer('fulfillment-customer@example.com');
        $admin = $this->createAdmin('fulfillment-admin@example.com');
        $online = $this->createOnlineManager();
        [$branch, , $branchStore] = $this->createStoreManagerWithStore('branch-a@example.com', 'Branch A');
        [$otherBranch] = $this->createStoreManagerWithStore('branch-b@example.com', 'Branch B');
        $product = $this->createProduct($branchStore, 'Fulfillment Bowl');

        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'confirmed',
            'payment_method' => 'cod',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => 120,
            'product_snapshot' => ['name' => 'Fulfillment Bowl'],
        ]);
        $allocation = OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id,
            'store_id' => $branchStore->id,
            'quantity' => 1,
            'stock_type' => 'location',
            'fulfillment_status' => 'reserved',
        ]);

        return [
            'admin' => $admin,
            'online' => $online,
            'branch' => $branch,
            'otherBranch' => $otherBranch,
            'customer' => $customerUser,
            'order' => $order,
            'allocation' => $allocation,
        ];
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '0999000077',
            'email' => 'fulfillment-online@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->updateOrCreate(
            ['system_key' => 'online-store'],
            [
                'store_manager_id' => $manager->id,
                'name' => 'Damascene Art Online',
                'kind' => 'online',
                'description' => 'Online store',
                'email' => 'online-store@example.com',
                'phone' => '0111111199',
                'address' => 'Damascus',
                'status' => 'active',
            ],
        );

        return $user;
    }

    private function createStorelessManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Storeless',
            'last_name' => 'Manager',
            'phone' => '0999000066',
            'email' => 'storeless@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);
        StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);

        return $user;
    }
}

<?php

namespace Tests\Feature\Messaging;

use App\Events\SupportConversationUpdated;
use App\Events\SupportMessageSent;
use App\Models\Customer;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\User;
use App\Notifications\SupportMessageReceivedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #262: a support conversation about a custom order or a wholesale request is the
 * admin's alone. The online manager keeps every other conversation of the shared inbox (#60).
 */
class AdminOnlyOrderConversationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('broadcasting.default', 'reverb');
        config()->set('broadcasting.connections.reverb.key', 'test-reverb-key');
        config()->set('broadcasting.connections.reverb.secret', 'test-reverb-secret');
        config()->set('broadcasting.connections.reverb.app_id', 'test-reverb-app');
        Broadcast::forgetDrivers();
        require base_path('routes/channels.php');
        Storage::fake('local');
        Notification::fake();
    }

    private function createOnlineManager(string $email = 'online-262@example.com'): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '0999000262',
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->updateOrCreate(
            ['system_key' => 'online-store'],
            ['store_manager_id' => $manager->id, 'name' => 'Damascene Art Online', 'kind' => 'online', 'status' => 'active'],
        );

        return $user;
    }

    private function createOrder(Customer $customer, string $type = SpecialOrder::TYPE_CUSTOM): SpecialOrder
    {
        return SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'type' => $type,
            'pudget' => 300,
            'status' => 'new',
        ]);
    }

    /** The customer writes from the support page; returns [conversation id, attachment id]. */
    private function customerWrites(User $customerUser, string $subject, ?SpecialOrder $order = null): array
    {
        $this->signInPortal($customerUser);
        $response = $this->post('/api/customers/support-conversations', array_filter([
            'subject' => $subject,
            'body' => 'About '.$subject,
            'image' => UploadedFile::fake()->createWithContent('ref.png', base64_decode(self::PNG)),
            'linked_type' => $order ? 'special_order' : null,
            'linked_id' => $order?->id,
        ]), ['Accept' => 'application/json'])->assertCreated();

        return [(int) $response->json('data.conversation.id'), (int) $response->json('data.message.attachments.0.id')];
    }

    public function test_online_manager_cannot_reach_a_conversation_about_a_custom_order_but_keeps_the_others(): void
    {
        [$customerUser, $customer] = $this->createCustomer('order-talk@example.com');
        $admin = $this->createAdmin('admin-262@example.com');
        $online = $this->createOnlineManager();
        $order = $this->createOrder($customer);

        [$orderTalk, $orderPhoto] = $this->customerWrites($customerUser, 'My custom tray', $order);
        [$shippingTalk] = $this->customerWrites($customerUser, 'Shipping question');

        $this->signInPortal($online);
        $key = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');

        $list = $this->getJson('/api/staff/support-conversations')->assertOk();
        $this->assertSame([$shippingTalk], array_column($list->json('data.conversations'), 'id'));
        $this->assertSame(1, $list->json('data.total_unread_count'));

        $this->getJson("/api/staff/support-conversations/{$orderTalk}")->assertNotFound();
        $this->postJson("/api/staff/support-conversations/{$orderTalk}/read")->assertNotFound();
        $this->get("/api/staff/support-conversations/{$orderTalk}/attachments/{$orderPhoto}")->assertNotFound();
        $this->postJson("/api/staff/support-conversations/{$orderTalk}/messages", ['body' => 'Hi'])->assertNotFound();
        $this->postJson("/api/staff/support-conversations/{$orderTalk}/claim")->assertNotFound();
        $this->postJson("/api/staff/support-conversations/{$orderTalk}/release")->assertNotFound();
        $this->postJson("/api/staff/support-conversations/{$orderTalk}/status", ['status' => 'closed'])->assertNotFound();
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => "private-support-conversations.{$orderTalk}.{$key}",
        ])->assertForbidden();

        // The rest of the shared inbox is unchanged for the online manager.
        $this->getJson("/api/staff/support-conversations/{$shippingTalk}")->assertOk();
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => "private-support-conversations.{$shippingTalk}.{$key}",
        ])->assertOk();
        $this->postJson("/api/staff/support-conversations/{$shippingTalk}/claim")->assertOk();

        // The admin sees and answers both.
        $this->signInPortal($admin);
        $adminList = $this->getJson('/api/staff/support-conversations')->assertOk();
        $this->assertEqualsCanonicalizing([$orderTalk, $shippingTalk], array_column($adminList->json('data.conversations'), 'id'));
        $this->getJson("/api/staff/support-conversations/{$orderTalk}")->assertOk();
        $this->get("/api/staff/support-conversations/{$orderTalk}/attachments/{$orderPhoto}")->assertOk();
        $this->postJson("/api/staff/support-conversations/{$orderTalk}/claim")->assertOk();
        $this->postJson("/api/staff/support-conversations/{$orderTalk}/messages", ['body' => 'We are on it.'])->assertCreated();
    }

    public function test_a_custom_order_contact_stays_admin_only_even_when_addressed_to_the_online_store(): void
    {
        [$user, $customer] = $this->createCustomer('contact-order@example.com');
        $online = $this->createOnlineManager();
        $admin = $this->createAdmin();
        $storeId = $online->storeManager->store->id;
        $order = $this->createOrder($customer);

        $this->signInPortal($user);
        $contact = $this->postJson('/api/customers/contact-us', [
            'subject' => 'My custom order',
            'message' => 'Can the size change?',
            'store_id' => $storeId,
            'linked_type' => 'special_order',
            'linked_id' => $order->id,
        ])->assertCreated();
        $id = $contact->json('data.contact_us.id');
        $threadId = $contact->json('data.conversation.id');
        $general = $this->postJson('/api/customers/contact-us', [
            'subject' => 'Delivery times',
            'message' => 'Do you deliver on Saturdays?',
            'store_id' => $storeId,
        ])->assertCreated();

        $this->signInPortal($online);
        $this->getJson("/api/staff/support-conversations/{$threadId}")->assertNotFound();
        $messages = $this->getJson('/api/online-manager/messages')->assertOk();
        $this->assertSame([$general->json('data.contact_us.id')], array_column($messages->json('data.messages'), 'id'));
        $this->postJson("/api/online-manager/messages/contact/{$id}/status", ['status' => 'replied'])->assertNotFound();

        $this->signInPortal($admin);
        $this->getJson("/api/staff/support-conversations/{$threadId}")->assertOk();
        $this->getJson('/api/admin/messages')->assertOk()->assertJsonFragment(['subject' => 'My custom order']);
    }

    public function test_only_the_admin_starts_a_conversation_about_an_order_and_the_server_names_it_by_type(): void
    {
        [$customerUser, $customer] = $this->createCustomer('start-262@example.com');
        $admin = $this->createAdmin('admin-start-262@example.com');
        $online = $this->createOnlineManager();
        $custom = $this->createOrder($customer);
        $wholesale = $this->createOrder($customer, SpecialOrder::TYPE_WHOLESALE);

        $this->signInPortal($online);
        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customerUser->id,
            'subject' => 'About your order',
            'body' => 'Hello',
            'linked_type' => 'special_order',
            'linked_id' => $custom->id,
        ])->assertForbidden();
        // Any id, even one that does not exist, gets the same answer.
        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customerUser->id,
            'subject' => 'About your order',
            'body' => 'Hello',
            'linked_type' => 'special_order',
            'linked_id' => 999999,
        ])->assertForbidden();

        $this->signInPortal($admin);
        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customerUser->id,
            'body' => 'We can make it in walnut.',
            'linked_type' => 'special_order',
            'linked_id' => $custom->id,
        ])->assertCreated()
            ->assertJsonPath('data.conversation.subject', "طلب مخصص #{$custom->id}")
            ->assertJsonPath('data.conversation.linked_record.type', 'special_order')
            ->assertJsonPath('data.conversation.linked_record.id', $custom->id)
            ->assertJsonPath('data.conversation.linked_record.order_type', 'custom');

        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customerUser->id,
            'subject' => 'Ignored: the order names the conversation',
            'body' => 'About the quantities.',
            'linked_type' => 'special_order',
            'linked_id' => $wholesale->id,
        ])->assertCreated()
            ->assertJsonPath('data.conversation.subject', "طلب جملة #{$wholesale->id}")
            ->assertJsonPath('data.conversation.linked_record.order_type', 'wholesale');

        // Without an order the subject stays required.
        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customerUser->id,
            'body' => 'Hello',
        ])->assertUnprocessable();
    }

    public function test_the_customer_s_order_picker_tells_a_wholesale_request_from_a_custom_order(): void
    {
        [$customerUser, $customer] = $this->createCustomer('picker-262@example.com');
        $custom = $this->createOrder($customer);
        $wholesale = $this->createOrder($customer, SpecialOrder::TYPE_WHOLESALE);

        $this->signInPortal($customerUser);
        $picker = collect($this->getJson('/api/customers/support-conversations/linkables')
            ->assertOk()
            ->json('data.special_orders'))->keyBy('id');

        $this->assertSame('custom', $picker[$custom->id]['order_type']);
        $this->assertSame('wholesale', $picker[$wholesale->id]['order_type']);
    }

    public function test_online_manager_hears_nothing_about_an_order_conversation_but_still_hears_the_others(): void
    {
        Event::fake([SupportMessageSent::class, SupportConversationUpdated::class]);
        [$customerUser, $customer] = $this->createCustomer('hear-262@example.com');
        $admin = $this->createAdmin('admin-hear-262@example.com');
        $online = $this->createOnlineManager();
        $order = $this->createOrder($customer);

        $adminKey = $this->staffKey($admin);
        $onlineKey = $this->staffKey($online);

        [$orderTalk] = $this->customerWrites($customerUser, 'My custom tray', $order);
        $this->postJson("/api/customers/support-conversations/{$orderTalk}/messages", ['body' => 'One more detail'])->assertCreated();
        [$shippingTalk] = $this->customerWrites($customerUser, 'Shipping question');

        foreach ([SupportMessageSent::class, SupportConversationUpdated::class] as $event) {
            $heard = $this->channelsHeard($event);
            $this->assertContains("private-support-conversations.{$orderTalk}.{$adminKey}", $heard[$orderTalk] ?? [], $event);
            $this->assertNotContains("private-support-conversations.{$orderTalk}.{$onlineKey}", $heard[$orderTalk] ?? [], $event);
            $this->assertContains("private-support-conversations.{$shippingTalk}.{$onlineKey}", $heard[$shippingTalk] ?? [], $event);
        }

        // The staff notifications: the admin gets one for each message, the online manager only the other conversation's.
        $this->assertSame(
            ["/admin/?page=messages&tab=support&conversation={$orderTalk}", "/admin/?page=messages&tab=support&conversation={$orderTalk}", "/admin/?page=messages&tab=support&conversation={$shippingTalk}"],
            SystemNotification::query()->where('user_id', $admin->id)->orderBy('id')->pluck('link')->all(),
        );
        $this->assertSame(
            ["/store/?page=messages&tab=support&conversation={$shippingTalk}"],
            SystemNotification::query()->where('user_id', $online->id)->orderBy('id')->pluck('link')->all(),
        );
        Notification::assertSentToTimes($online, SupportMessageReceivedNotification::class, 1);
        Notification::assertSentToTimes($admin, SupportMessageReceivedNotification::class, 3);
    }

    public function test_the_admin_board_carries_each_order_s_conversation(): void
    {
        [$customerUser, $customer] = $this->createCustomer('board-262@example.com');
        $admin = $this->createAdmin('admin-board-262@example.com');
        $talked = $this->createOrder($customer);
        $quiet = $this->createOrder($customer, SpecialOrder::TYPE_WHOLESALE);

        // Two conversations about one order: the open one wins over a newer closed one.
        [$older] = $this->customerWrites($customerUser, 'First question', $talked);
        [$newer] = $this->customerWrites($customerUser, 'Second question', $talked);
        $this->signInPortal($admin);
        $this->postJson("/api/staff/support-conversations/{$newer}/status", ['status' => 'closed'])->assertOk();

        $list = $this->getJson('/api/admin/special-requests')->assertOk();
        $byId = collect($list->json('data.requests'))->keyBy('id');
        $this->assertSame($customerUser->id, $byId[$talked->id]['customer']['user_id']);
        $this->assertSame(['id' => $older, 'status' => 'open', 'unread' => 1], array_intersect_key(
            $byId[$talked->id]['support_conversation'],
            array_flip(['id', 'status', 'unread']),
        ));
        $this->assertNotNull($byId[$talked->id]['support_conversation']['last_message_at']);
        $this->assertNull($byId[$quiet->id]['support_conversation']);

        $this->getJson("/api/admin/special-requests/{$talked->id}")
            ->assertOk()
            ->assertJsonPath('data.request.support_conversation.id', $older);

        // Once every conversation is closed, the newest one stands for the order.
        $this->postJson("/api/staff/support-conversations/{$older}/status", ['status' => 'closed'])->assertOk();
        $this->getJson("/api/admin/special-requests/{$talked->id}")
            ->assertOk()
            ->assertJsonPath('data.request.support_conversation.id', $newer)
            ->assertJsonPath('data.request.support_conversation.status', 'closed');
    }

    private function staffKey(User $staff): string
    {
        $this->signInPortal($staff);

        return (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
    }

    /**
     * The channel names each conversation's events went to, with the inbox channel
     * written as its conversation channel so both events read the same way.
     *
     * @return array<int, array<int, string>>
     */
    private function channelsHeard(string $event): array
    {
        $heard = [];
        foreach (Event::dispatched($event) as [$dispatched]) {
            foreach ($dispatched->broadcastOn() as $channel) {
                $heard[$dispatched->conversationId][] = preg_replace(
                    '/^private-support-inbox\./',
                    "private-support-conversations.{$dispatched->conversationId}.",
                    $channel->name,
                );
            }
        }

        return $heard;
    }
}

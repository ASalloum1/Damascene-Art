<?php

namespace Tests\Feature\Messaging;

use App\Events\SupportConversationUpdated;
use App\Events\SupportMessageSent;
use App\Models\Admin;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CustomerSupportConversationTest extends TestCase
{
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

    private function createCustomer(string $firstName, string $email): array
    {
        $user = User::create([
            'first_name' => $firstName,
            'last_name' => 'Buyer',
            'phone' => '09'.random_int(10000000, 99999999),
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);
        $customer = Customer::create(['user_id' => $user->id]);

        return [$user, $customer];
    }

    private function createAdmin(string $email = 'admin-sup@example.com'): User
    {
        $user = User::create([
            'first_name' => 'Stores',
            'last_name' => 'Director',
            'phone' => '09'.random_int(10000000, 99999999),
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'admin',
            'status' => 'active',
        ]);
        Admin::create(['user_id' => $user->id]);

        return $user;
    }

    private function createOnlineManager(string $firstName = 'Online', string $email = 'online-sup@example.com'): User
    {
        $user = User::create([
            'first_name' => $firstName,
            'last_name' => 'Manager',
            'phone' => '09'.random_int(10000000, 99999999),
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);
        Store::query()->where('system_key', 'online-store')->update([
            'store_manager_id' => $manager->id,
        ]);

        return $user;
    }

    private function createBranchManager(string $storeName, string $email): array
    {
        $user = User::create([
            'first_name' => 'Branch',
            'last_name' => $storeName,
            'phone' => '09'.random_int(10000000, 99999999),
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);
        $store = Store::create([
            'name' => $storeName,
            'kind' => 'physical',
            'status' => 'active',
            'store_manager_id' => $manager->id,
        ]);

        return [$user, $store];
    }

    public function test_contact_us_creates_support_conversation_with_owned_record_private_image_and_customer_channel_isolation(): void
    {
        Storage::fake('local');
        Event::fake([SupportMessageSent::class, SupportConversationUpdated::class]);

        [$customerUser, $customer] = $this->createCustomer('Lina', 'lina-support@example.com');
        [$otherCustomerUser, $otherCustomer] = $this->createCustomer('Omar', 'omar-support@example.com');

        $ownedOrder = Cart::create([
            'customer_id' => $customer->id,
            'status' => 'confirmed',
            'payment_method' => 'cod',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);

        $otherOrder = Cart::create([
            'customer_id' => $otherCustomer->id,
            'status' => 'confirmed',
            'payment_method' => 'cod',
            'total_price_before_coupon' => 90,
            'total_price_after_coupon' => 90,
        ]);

        $this->signInPortal($customerUser);

        // Linking another customer's order must be rejected.
        $this->postJson('/api/customers/contact-us', [
            'subject' => 'Not my order',
            'message' => 'Trying to link someone else order.',
            'linked_type' => 'order',
            'linked_id' => $otherOrder->id,
        ])->assertStatus(403);

        // Valid Contact Us with owned order and image creates ContactUs + linked support conversation.
        $pngBytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
        $image = UploadedFile::fake()->createWithContent('damage.png', $pngBytes);
        $createRes = $this->post('/api/customers/contact-us', [
            'subject' => 'Damaged box corner',
            'message' => 'Please check the corner photo of my order.',
            'description' => 'Order inquiry',
            'linked_type' => 'order',
            'linked_id' => $ownedOrder->id,
            'image' => $image,
        ], ['Accept' => 'application/json']);

        $createRes->assertCreated()
            ->assertJsonPath('data.contact_us.subject', 'Damaged box corner')
            ->assertJsonPath('data.conversation.kind', 'customer_support')
            ->assertJsonPath('data.conversation.status', 'open')
            ->assertJsonPath('data.conversation.linked_record.type', 'order')
            ->assertJsonPath('data.conversation.linked_record.id', $ownedOrder->id)
            // The order's own number, as everywhere else: a customer and a colleague do not know the row's id.
            ->assertJsonPath('data.conversation.linked_record.reference', ApiPresenter::orderNumber($ownedOrder->fresh()));

        $conversationId = (int) $createRes->json('data.conversation.id');
        $this->assertGreaterThan(0, $conversationId);

        // Customer can list & read their conversation with private attachment.
        $this->getJson('/api/customers/support-conversations')
            ->assertOk()
            ->assertJsonCount(1, 'data.conversations')
            ->assertJsonPath('data.conversations.0.id', $conversationId);

        $showRes = $this->getJson('/api/customers/support-conversations/'.$conversationId)
            ->assertOk()
            ->assertJsonPath('data.conversation.id', $conversationId)
            ->assertJsonCount(1, 'data.messages')
            ->assertJsonCount(1, 'data.messages.0.attachments');

        $attachmentUrl = (string) $showRes->json('data.messages.0.attachments.0.url');
        $messageId = (int) $showRes->json('data.messages.0.id');
        $this->assertStringStartsWith('/api/customers/support-conversations/'.$conversationId.'/attachments/', $attachmentUrl);

        $attRes = $this->get($attachmentUrl)->assertOk();
        $this->assertStringContainsString('private', (string) $attRes->headers->get('Cache-Control'));
        $this->assertStringContainsString('no-store', (string) $attRes->headers->get('Cache-Control'));

        // Immutability: no PUT/DELETE on sent messages.
        $this->putJson('/api/customers/support-conversations/'.$conversationId.'/messages/'.$messageId, ['body' => 'edit'])->assertNotFound();
        $this->deleteJson('/api/customers/support-conversations/'.$conversationId.'/messages/'.$messageId)->assertNotFound();

        // Customer Reverb private channel auth succeeds for own thread and own inbox channel.
        $customerChannelKey = (string) $this->getJson('/api/customers/me')->assertOk()->json('data.user.broadcast_channel_key');
        $this->assertNotSame('', $customerChannelKey);
        $this->postJson('/api/customers/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-support-conversations.'.$conversationId.'.'.$customerChannelKey,
        ])->assertOk();
        $this->postJson('/api/customers/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-customer-support-inbox.'.$customerChannelKey,
        ])->assertOk();

        // Customer cannot subscribe to staff-only support-inbox channel.
        $this->postJson('/api/customers/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-support-inbox.'.$customerChannelKey,
        ])->assertForbidden();

        // Another customer is denied channel auth, history, reply, read, and attachment.
        $this->signInPortal($otherCustomerUser);
        $otherCustomerKey = (string) $this->getJson('/api/customers/me')->assertOk()->json('data.user.broadcast_channel_key');
        $this->getJson('/api/customers/support-conversations/'.$conversationId)->assertForbidden();
        $this->postJson('/api/customers/support-conversations/'.$conversationId.'/messages', ['body' => 'snoop'])->assertForbidden();
        $this->postJson('/api/customers/support-conversations/'.$conversationId.'/read')->assertForbidden();
        $this->get($attachmentUrl)->assertForbidden();
        $this->postJson('/api/customers/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-support-conversations.'.$conversationId.'.'.$otherCustomerKey,
        ])->assertForbidden();
        $this->postJson('/api/customers/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-support-conversations.'.$conversationId.'.'.$customerChannelKey,
        ])->assertForbidden();
    }

    public function test_shared_staff_inbox_claims_conflicts_unified_support_identity_close_reopen_proactive_and_branch_denial(): void
    {
        Storage::fake('local');
        Event::fake([SupportMessageSent::class, SupportConversationUpdated::class]);

        [$customerUser] = $this->createCustomer('Salma', 'salma-support@example.com');
        $admin = $this->createAdmin('admin-inbox@example.com');
        $online1 = $this->createOnlineManager('OnlineOne', 'online1@example.com');
        [$branchUser, $branchStore] = $this->createBranchManager('Hamidiyah', 'branch-denied@example.com');

        // Seed a legacy store-manager contact notification to verify historical disclosure is blocked.
        SystemNotification::query()->create([
            'audience' => 'store-manager',
            'store_id' => $branchStore->id,
            'user_id' => null,
            'type' => 'message',
            'title' => 'رسالة جديدة من العملاء',
            'description' => 'رسالة جديدة بعنوان "Secret" من Salma Buyer.',
            'link' => '/store/messages',
            'is_read' => false,
        ]);

        // Customer starts support conversation via Contact Us.
        $this->signInPortal($customerUser);
        $pngBytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
        $createRes = $this->post('/api/customers/contact-us', [
            'subject' => 'Shipping inquiry',
            'message' => 'Can you confirm courier timing?',
            'store_id' => $branchStore->id,
            'image' => UploadedFile::fake()->createWithContent('box.png', $pngBytes),
        ], ['Accept' => 'application/json'])->assertCreated();

        $conversationId = (int) $createRes->json('data.conversation.id');
        $firstMsgId = (int) $createRes->json('data.message.id');
        $attachmentId = (int) $createRes->json('data.message.attachments.0.id');

        // Branch manager is denied all support endpoints, channels, attachments, legacy messages, and legacy contact notifications.
        $this->signInPortal($branchUser);
        $this->getJson('/api/staff/support-conversations')->assertForbidden();
        $this->getJson('/api/staff/support-conversations/'.$conversationId)->assertForbidden();
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/claim')->assertForbidden();
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/messages', ['body' => 'nope'])->assertForbidden();
        $this->get('/api/staff/support-conversations/'.$conversationId.'/attachments/'.$attachmentId)->assertForbidden();
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-support-conversations.'.$conversationId,
        ])->assertForbidden();
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-support-inbox',
        ])->assertForbidden();
        $this->getJson('/api/store-manager/messages')->assertForbidden();
        $this->postJson('/api/store-manager/messages/contact/1/status', ['status' => 'replied'])->assertForbidden();
        $branchNotifs = $this->getJson('/api/store-manager/notifications')->assertOk();
        $this->assertStringNotContainsString('Salma Buyer', (string) $branchNotifs->getContent());

        // Online Manager 1 sees the thread, authorizes private-support-inbox, and claims it.
        $this->signInPortal($online1);
        $online1ChannelKey = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-support-inbox.'.$online1ChannelKey,
        ])->assertOk();
        $this->getJson('/api/staff/support-conversations')
            ->assertOk()
            ->assertJsonPath('data.conversations.0.id', $conversationId)
            ->assertJsonPath('data.conversations.0.unread_count', 1);

        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/claim')
            ->assertOk()
            ->assertJsonPath('data.conversation.claimed_by.id', $online1->id);

        // Idempotent claim by same owner.
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/claim')->assertOk();

        // Admin sees Online Manager 1's claim; normal claim without takeover conflicts (409),
        // while Admin can intervene and reply without hijacking Online Manager 1's claim.
        $this->signInPortal($admin);
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/claim')->assertStatus(409);
        $this->getJson('/api/staff/support-conversations')
            ->assertOk()
            ->assertJsonPath('data.conversations.0.claimed_by.id', $online1->id);

        $adminReply = $this->postJson('/api/staff/support-conversations/'.$conversationId.'/messages', [
            'body' => 'Admin intervention: courier arrives at 16:00.',
        ])->assertCreated()
            ->assertJsonPath('data.conversation.claimed_by.id', $online1->id)
            ->assertJsonPath('data.message.sender.id', $admin->id);

        // Admin explicit takeover succeeds; Online Manager then gets 409 Conflict on claim and reply!
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/claim', ['takeover' => true])
            ->assertOk()
            ->assertJsonPath('data.conversation.claimed_by.id', $admin->id);

        $this->signInPortal($online1);
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/claim')->assertStatus(409);
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/messages', ['body' => 'conflict reply'])->assertStatus(409);

        // Admin releases claim so Online Manager can claim & close.
        $this->signInPortal($admin);
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/release')
            ->assertOk()
            ->assertJsonPath('data.conversation.claimed_by', null);

        $this->signInPortal($online1);
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/claim')
            ->assertOk()
            ->assertJsonPath('data.conversation.claimed_by.id', $online1->id);

        $replyMsgId = (int) $adminReply->json('data.message.id');

        // Customer sees unified Support Team identity, never internal staff name/email/user_id.
        $this->signInPortal($customerUser);
        $customerShow = $this->getJson('/api/customers/support-conversations/'.$conversationId)->assertOk();
        $customerShow->assertJsonPath('data.messages.1.sender_role', 'support_team')
            ->assertJsonPath('data.messages.1.sender_display_name', 'فريق الدعم')
            ->assertJsonPath('data.messages.1.sender_display_name_en', 'Support Team');
        $this->assertStringNotContainsString('Stores Director', (string) $customerShow->getContent());
        $this->assertStringNotContainsString('admin-inbox@example.com', (string) $customerShow->getContent());

        // Monotonic read cursor: advance to replyMsgId, then attempt lower firstMsgId -> stays replyMsgId.
        $this->postJson('/api/customers/support-conversations/'.$conversationId.'/read', [
            'last_read_message_id' => $replyMsgId,
        ])->assertOk()->assertJsonPath('data.last_read_message_id', $replyMsgId);

        $this->postJson('/api/customers/support-conversations/'.$conversationId.'/read', [
            'last_read_message_id' => $firstMsgId,
        ])->assertOk()->assertJsonPath('data.last_read_message_id', $replyMsgId);

        // Online Manager 1 closes the thread -> clears claim.
        $this->signInPortal($online1);
        $this->postJson('/api/staff/support-conversations/'.$conversationId.'/status', ['status' => 'closed'])
            ->assertOk()
            ->assertJsonPath('data.conversation.status', 'closed')
            ->assertJsonPath('data.conversation.claimed_by', null);

        // Customer replies on closed thread -> auto-reopens into unclaimed open queue!
        $this->signInPortal($customerUser);
        $this->postJson('/api/customers/support-conversations/'.$conversationId.'/messages', [
            'body' => 'Actually I need to change the delivery address.',
        ])->assertCreated()
            ->assertJsonPath('data.reopened', true)
            ->assertJsonPath('data.conversation.status', 'open');

        $this->post('/api/customers/support-conversations/'.$conversationId.'/messages', [
            'image' => UploadedFile::fake()->createWithContent('address.png', $pngBytes),
        ], ['Accept' => 'application/json'])->assertCreated();

        // Each notification keeps what the customer did, their name and their words: the English screen writes its own sentence.
        $customerName = $customerUser->first_name.' '.$customerUser->last_name;
        $notifications = SystemNotification::query()->where('user_id', $admin->id)->orderBy('id')->get();
        $this->assertSame([
            ["محادثة دعم جديدة من \u{2068}{$customerName}\u{2069}", 'Can you confirm courier timing?'],
            ["إعادة فتح محادثة دعم من \u{2068}{$customerName}\u{2069}", 'Actually I need to change the delivery address.'],
            ["رد جديد في دعم العملاء من \u{2068}{$customerName}\u{2069}", 'أرسل صورة مرفقة في محادثة دعم.'],
        ], $notifications->map(fn (SystemNotification $row): array => [$row->title, $row->description])->all());
        $this->assertSame([
            ['key' => 'support_message', 'event' => 'created', 'customer' => $customerName, 'preview' => 'Can you confirm courier timing?'],
            ['key' => 'support_message', 'event' => 'reopened', 'customer' => $customerName, 'preview' => 'Actually I need to change the delivery address.'],
            ['key' => 'support_message', 'event' => 'customer_replied', 'customer' => $customerName, 'preview' => null],
        ], $notifications->pluck('translation')->all());

        // Proactive support initiation by Online Manager. A conversation about a custom
        // order is the admin's alone (#262): AdminOnlyOrderConversationTest covers it.
        $this->signInPortal($online1);
        $this->getJson('/api/staff/support-conversations/customers')->assertOk();
        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customerUser->id,
            'subject' => 'Update on your delivery',
            'body' => 'Your courier is booked for tomorrow.',
        ])->assertCreated()
            ->assertJsonPath('data.conversation.linked_record', null)
            ->assertJsonPath('data.conversation.claimed_by.id', $online1->id);
    }

    public function test_fulfillment_messages_in_messages_respect_branch_online_and_admin_scopes_without_leaking_customer_pii(): void
    {
        [$customerUser, $customer] = $this->createCustomer('PrivateCust', 'private-cust@example.com');
        $admin = $this->createAdmin('admin-ful@example.com');
        $online = $this->createOnlineManager('OnlineFul', 'online-ful@example.com');
        [$branchAUser, $branchA] = $this->createBranchManager('BranchA', 'branch-a@example.com');
        [$branchBUser, $branchB] = $this->createBranchManager('BranchB', 'branch-b@example.com');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        $category = Category::create(['name' => 'Mosaic']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Inlaid Box',
            'price' => 100,
            'amount' => 10,
            'status' => 'active',
        ]);

        $order = Cart::create([
            'customer_id' => $customer->id,
            'status' => 'confirmed',
            'payment_method' => 'cod',
            'total_price_before_coupon' => 300,
            'total_price_after_coupon' => 300,
        ]);

        $line = ProductCart::create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 3,
            'sum_price' => 300,
            'product_snapshot' => ['name' => 'Inlaid Box'],
        ]);

        $allocA = OrderItemAllocation::create([
            'product_cart_id' => $line->id,
            'store_id' => $branchA->id,
            'quantity' => 1,
            'stock_type' => 'location',
            'fulfillment_status' => 'reserved',
        ]);
        $allocB = OrderItemAllocation::create([
            'product_cart_id' => $line->id,
            'store_id' => $branchB->id,
            'quantity' => 1,
            'stock_type' => 'location',
            'fulfillment_status' => 'reserved',
        ]);
        $allocW = OrderItemAllocation::create([
            'product_cart_id' => $line->id,
            'store_id' => $warehouse->id,
            'quantity' => 1,
            'stock_type' => 'location',
            'fulfillment_status' => 'reserved',
        ]);

        OrderFulfillmentMessage::create([
            'order_item_allocation_id' => $allocA->id,
            'actor_user_id' => $online->id,
            'actor_name' => 'OnlineFul Manager',
            'body' => 'Branch A prepare 1 unit',
        ]);
        OrderFulfillmentMessage::create([
            'order_item_allocation_id' => $allocB->id,
            'actor_user_id' => $online->id,
            'actor_name' => 'OnlineFul Manager',
            'body' => 'Branch B secret note',
        ]);
        OrderFulfillmentMessage::create([
            'order_item_allocation_id' => $allocW->id,
            'actor_user_id' => $admin->id,
            'actor_name' => 'Stores Director',
            'body' => 'Warehouse packing started',
        ]);

        // Branch A sees ONLY allocA, no customer PII, and cannot post to allocB.
        $this->signInPortal($branchAUser);
        $branchARes = $this->getJson('/api/staff/fulfillment-messages')
            ->assertOk()
            ->assertJsonCount(1, 'data.threads')
            ->assertJsonPath('data.threads.0.allocation_id', $allocA->id)
            ->assertJsonPath('data.threads.0.task_link', "/store/?page=order-fulfillment-tasks&allocation={$allocA->id}&order={$order->id}");
        $this->assertStringNotContainsString('PrivateCust', (string) $branchARes->getContent());
        $this->assertStringNotContainsString('private-cust@example.com', (string) $branchARes->getContent());
        $this->assertStringNotContainsString('Branch B secret note', (string) $branchARes->getContent());

        $this->postJson('/api/staff/fulfillment-messages/'.$allocB->id.'/messages', ['body' => 'unauthorized'])
            ->assertForbidden();

        $this->postJson('/api/staff/fulfillment-messages/'.$allocA->id.'/messages', ['body' => 'Branch A packed'])
            ->assertCreated()
            ->assertJsonPath('data.message.body', 'Branch A packed');

        // Confirm message appears in task card too!
        $this->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonFragment(['body' => 'Branch A packed']);

        // Online Manager sees all 3 allocations and can reply.
        $this->signInPortal($online);
        $onlineThreads = $this->getJson('/api/staff/fulfillment-messages')
            ->assertOk()
            ->assertJsonCount(3, 'data.threads')
            ->json('data.threads');
        $onlineAllocA = collect($onlineThreads)->firstWhere('allocation_id', $allocA->id);
        $this->assertSame("/store/?page=online-orders&order={$order->id}&allocation={$allocA->id}", $onlineAllocA['task_link']);
        // The English staff page names the warehouse by its kind, so each thread sends it (#201).
        $this->assertSame('physical', $onlineAllocA['source_store_kind']);
        $this->assertSame('warehouse', collect($onlineThreads)->firstWhere('allocation_id', $allocW->id)['source_store_kind']);

        $this->postJson('/api/staff/fulfillment-messages/'.$allocB->id.'/messages', ['body' => 'Online follow-up to B'])
            ->assertCreated();

        // Admin sees warehouse + intervention allocations with proper links and can intervene.
        $this->signInPortal($admin);
        $adminThreads = $this->getJson('/api/staff/fulfillment-messages')
            ->assertOk()
            ->assertJsonCount(3, 'data.threads')
            ->json('data.threads');

        $warehouseThread = collect($adminThreads)->firstWhere('allocation_id', $allocW->id);
        $branchThread = collect($adminThreads)->firstWhere('allocation_id', $allocA->id);
        $this->assertSame("/admin/?page=warehouse-fulfillment&allocation={$allocW->id}&order={$order->id}", $warehouseThread['task_link']);
        $this->assertSame('warehouse', $warehouseThread['scope']);
        $this->assertSame("/admin/?page=orders&order={$order->id}&allocation={$allocA->id}", $branchThread['task_link']);
        $this->assertSame('intervention', $branchThread['scope']);

        $this->postJson('/api/staff/fulfillment-messages/'.$allocA->id.'/messages', ['body' => 'Admin intervention on A'])
            ->assertCreated();

        // While the order is open a task without a message is there to write about; once the order is closed only the
        // tasks that somebody wrote about stay (#404).
        $allocW->messages()->delete();
        $this->getJson('/api/staff/fulfillment-messages')->assertOk()->assertJsonCount(3, 'data.threads');
        $order->update(['status' => 'completed']);
        $closed = $this->getJson('/api/staff/fulfillment-messages')->assertOk()->json('data.threads');
        $this->assertEqualsCanonicalizing([$allocA->id, $allocB->id], array_column($closed, 'allocation_id'));
    }
}

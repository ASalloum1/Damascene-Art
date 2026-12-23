<?php

namespace Tests\Feature\Messaging;

use App\Events\InternalMessageSent;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\User;
use App\Notifications\InternalMessageReceivedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class InternalConversationTest extends TestCase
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

    private function createOnlineManager(string $email = 'online@example.com'): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '0999000099',
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);

        $manager = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);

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

    public function test_two_managers_exchange_text_and_image_while_third_admin_is_denied_every_surface(): void
    {
        Storage::fake('local');
        Event::fake([InternalMessageSent::class]);
        Notification::fake();

        [$managerA] = $this->createStoreManagerWithStore('manager-a@example.com', 'Downtown Branch');
        $onlineManagerB = $this->createOnlineManager('online-b@example.com');
        $nonParticipantAdminC = $this->createAdmin('admin-c@example.com');
        [$customerD] = $this->createCustomer('customer-d@example.com');

        // Disabled manager must not appear as an active contact or be messageable.
        $disabledManager = User::query()->create([
            'first_name' => 'Disabled',
            'last_name' => 'Staff',
            'phone' => '0999000088',
            'email' => 'disabled-staff@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'disabled',
        ]);
        StoreManager::query()->create(['user_id' => $disabledManager->id, 'status' => 'inactive']);

        // 1. Manager A lists active staff contacts.
        $this->signInPortal($managerA);
        $contactsResponse = $this->getJson('/api/staff/internal-conversations/contacts')
            ->assertOk();

        $contactIds = collect($contactsResponse->json('data.contacts'))->pluck('id')->all();
        $this->assertContains($onlineManagerB->id, $contactIds);
        $this->assertContains($nonParticipantAdminC->id, $contactIds);
        $this->assertNotContains($managerA->id, $contactIds);
        $this->assertNotContains($customerD->id, $contactIds);
        $this->assertNotContains($disabledManager->id, $contactIds);

        // 2. Manager A starts a direct conversation with Online Manager B (idempotent on second call).
        $createResponse = $this->postJson('/api/staff/internal-conversations', [
            'recipient_user_id' => $onlineManagerB->id,
        ])->assertCreated();

        $conversationId = (int) $createResponse->json('data.conversation.id');
        $this->assertGreaterThan(0, $conversationId);

        $secondCreateResponse = $this->postJson('/api/staff/internal-conversations', [
            'recipient_user_id' => $onlineManagerB->id,
        ])->assertOk();
        $this->assertSame($conversationId, (int) $secondCreateResponse->json('data.conversation.id'));

        // 3. Manager A sends a text + private image message.
        $pngBytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=');
        $image = UploadedFile::fake()->createWithContent('mosaic-box.png', $pngBytes);
        $sendResponse = $this->post('/api/staff/internal-conversations/'.$conversationId.'/messages', [
            'body' => 'Transfer batch #42 is ready for online pickup.',
            'image' => $image,
        ], ['Accept' => 'application/json'])->assertCreated();

        $messageId = (int) $sendResponse->json('data.message.id');
        $attachmentId = (int) $sendResponse->json('data.message.attachments.0.id');
        $attachmentUrl = (string) $sendResponse->json('data.message.attachments.0.url');

        $this->assertSame('Transfer batch #42 is ready for online pickup.', $sendResponse->json('data.message.body'));
        $this->assertStringStartsWith('/api/staff/internal-conversations/'.$conversationId.'/attachments/'.$attachmentId, $attachmentUrl);
        $this->assertStringNotContainsString('/storage/', $attachmentUrl);
        $this->assertArrayNotHasKey('path', $sendResponse->json('data.message.attachments.0'));

        Event::assertDispatched(InternalMessageSent::class, function (InternalMessageSent $event) use ($conversationId, $messageId): bool {
            return $event->conversationId === $conversationId
                && (int) $event->messagePayload['id'] === $messageId;
        });

        Notification::assertSentTo($onlineManagerB, InternalMessageReceivedNotification::class);
        Notification::assertNotSentTo($managerA, InternalMessageReceivedNotification::class);
        Notification::assertNotSentTo($nonParticipantAdminC, InternalMessageReceivedNotification::class);

        // 4. Manager A can authorize the private conversation channel and own user channel.
        $managerAKey = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-internal-conversations.'.$conversationId.'.'.$managerAKey,
        ])->assertOk()->assertJsonStructure(['auth']);

        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-App.Models.User.'.$managerA->id.'.'.$managerAKey,
        ])->assertOk()->assertJsonStructure(['auth']);

        // 5. Non-participant Admin C is denied channel auth, history, send, read, attachment, and private notifications.
        $this->signInPortal($nonParticipantAdminC);
        $adminCKey = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');

        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-internal-conversations.'.$conversationId.'.'.$adminCKey,
        ])->assertForbidden();

        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-App.Models.User.'.$onlineManagerB->id.'.'.$adminCKey,
        ])->assertForbidden();

        $this->getJson('/api/staff/internal-conversations/'.$conversationId)->assertForbidden();
        $this->postJson('/api/staff/internal-conversations/'.$conversationId.'/messages', [
            'body' => 'Should be blocked',
        ])->assertForbidden();
        $this->postJson('/api/staff/internal-conversations/'.$conversationId.'/read')->assertForbidden();
        $this->get($attachmentUrl, ['Accept' => 'application/json'])->assertForbidden();

        $recipientNotification = SystemNotification::query()
            ->where('user_id', $onlineManagerB->id)
            ->where('type', 'message')
            ->latest('id')
            ->first();
        $this->assertNotNull($recipientNotification);
        $this->assertStringContainsString('conversation='.$conversationId, (string) $recipientNotification->link);
        $senderName = $managerA->first_name.' '.$managerA->last_name;
        $this->assertSame("رسالة داخلية من \u{2068}{$senderName}\u{2069}", $recipientNotification->title);
        $this->assertSame('Transfer batch #42 is ready for online pickup.', $recipientNotification->description);
        $this->assertSame(['key' => 'internal_message', 'sender' => $senderName, 'preview' => 'Transfer batch #42 is ready for online pickup.'], $recipientNotification->translation);

        $adminNotifications = $this->getJson('/api/admin/notifications')->assertOk()->json('data.notifications');
        $this->assertNotContains($recipientNotification->id, collect($adminNotifications)->pluck('id')->all());

        $this->postJson('/api/admin/notifications/'.$recipientNotification->id.'/read')->assertNotFound();
        $this->postJson('/api/admin/notifications/read-all')->assertOk();
        $this->assertFalse((bool) $recipientNotification->fresh()->is_read);

        // 6. Online Manager B sees unread count, notification, history, attachment, and can mark read.
        $this->signInPortal($onlineManagerB);
        $onlineBKey = (string) $this->getJson('/api/staff/me')->assertOk()->json('data.user.broadcast_channel_key');

        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-internal-conversations.'.$conversationId.'.'.$onlineBKey,
        ])->assertOk()->assertJsonStructure(['auth']);

        $listResponse = $this->getJson('/api/staff/internal-conversations')->assertOk();
        $this->assertSame(1, (int) $listResponse->json('data.total_unread_count'));
        $this->assertSame(1, (int) $listResponse->json('data.conversations.0.unread_count'));

        $onlineNotifications = $this->getJson('/api/online-manager/notifications')->assertOk()->json('data.notifications');
        $this->assertContains($recipientNotification->id, collect($onlineNotifications)->pluck('id')->all());

        $historyResponse = $this->getJson('/api/staff/internal-conversations/'.$conversationId)->assertOk();
        $this->assertCount(1, $historyResponse->json('data.messages'));
        $this->assertSame('Transfer batch #42 is ready for online pickup.', $historyResponse->json('data.messages.0.body'));

        $attachmentResponse = $this->get($attachmentUrl);
        $attachmentResponse->assertOk();
        $this->assertStringContainsString('private', strtolower((string) $attachmentResponse->headers->get('Cache-Control')));
        $this->assertStringContainsString('no-store', strtolower((string) $attachmentResponse->headers->get('Cache-Control')));

        $this->postJson('/api/staff/internal-conversations/'.$conversationId.'/read')->assertOk();

        $afterReadList = $this->getJson('/api/staff/internal-conversations')->assertOk();
        $this->assertSame(0, (int) $afterReadList->json('data.total_unread_count'));
        $this->assertSame(0, (int) $afterReadList->json('data.conversations.0.unread_count'));
        $this->assertTrue((bool) $recipientNotification->fresh()->is_read);

        // 7. Customer D is denied staff messaging and staff broadcasting auth.
        $this->signInPortal($customerD);
        $this->getJson('/api/staff/internal-conversations')->assertUnauthorized();
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => 'private-internal-conversations.'.$conversationId,
        ])->assertUnauthorized();
    }

    public function test_validation_immutability_image_only_branch_to_branch_and_monotonic_read_cursor(): void
    {
        Storage::fake('local');
        Event::fake([InternalMessageSent::class]);
        Notification::fake();

        [$branchA] = $this->createStoreManagerWithStore('branch-a@example.com', 'Branch A');
        [$branchB] = $this->createStoreManagerWithStore('branch-b@example.com', 'Branch B');
        [$branchC] = $this->createStoreManagerWithStore('branch-c@example.com', 'Branch C');
        [$customer] = $this->createCustomer('cust-val@example.com');

        $this->signInPortal($branchA);

        // Cannot message self or customer.
        $this->postJson('/api/staff/internal-conversations', ['recipient_user_id' => $branchA->id])->assertStatus(422);
        $this->postJson('/api/staff/internal-conversations', ['recipient_user_id' => $customer->id])->assertStatus(422);

        // Branch A <-> Branch B works.
        $convId = (int) $this->postJson('/api/staff/internal-conversations', [
            'recipient_user_id' => $branchB->id,
        ])->assertCreated()->json('data.conversation.id');

        // Empty body + no image rejected.
        $this->postJson('/api/staff/internal-conversations/'.$convId.'/messages', [
            'body' => '   ',
        ])->assertStatus(422);

        // Non-image rejected.
        $badFile = UploadedFile::fake()->create('notes.txt', 10, 'text/plain');
        $this->post('/api/staff/internal-conversations/'.$convId.'/messages', [
            'image' => $badFile,
        ], ['Accept' => 'application/json'])->assertStatus(422);

        // Image-only message succeeds.
        $pngBytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=');
        $msg1Id = (int) $this->post('/api/staff/internal-conversations/'.$convId.'/messages', [
            'image' => UploadedFile::fake()->createWithContent('only-image.png', $pngBytes),
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.message.id');

        $msg2Id = (int) $this->postJson('/api/staff/internal-conversations/'.$convId.'/messages', [
            'body' => 'Second message',
        ])->assertCreated()->json('data.message.id');

        // Immutability: no edit/delete routes exist for messages.
        $this->putJson('/api/staff/internal-conversations/'.$convId.'/messages/'.$msg1Id, ['body' => 'edited'])->assertNotFound();
        $this->deleteJson('/api/staff/internal-conversations/'.$convId.'/messages/'.$msg1Id)->assertNotFound();

        // Sender's own messages do not count as unread for sender.
        $senderList = $this->getJson('/api/staff/internal-conversations')->assertOk();
        $this->assertSame(0, (int) $senderList->json('data.total_unread_count'));

        // Recipient B reads up to msg2, then trying to move cursor backwards to msg1 stays at msg2.
        $this->signInPortal($branchB);
        $this->postJson('/api/staff/internal-conversations/'.$convId.'/read', [
            'last_read_message_id' => $msg2Id,
        ])->assertOk()->assertJsonPath('data.last_read_message_id', $msg2Id);

        $this->postJson('/api/staff/internal-conversations/'.$convId.'/read', [
            'last_read_message_id' => $msg1Id,
        ])->assertOk()->assertJsonPath('data.last_read_message_id', $msg2Id);

        // Third branch manager C is denied.
        $this->signInPortal($branchC);
        $this->getJson('/api/staff/internal-conversations/'.$convId)->assertForbidden();
        $this->postJson('/api/staff/broadcasting/auth', [
            'socket_id' => '9999.1111',
            'channel_name' => 'private-internal-conversations.'.$convId,
        ])->assertForbidden();
    }

    public function test_broadcast_notification_uses_sync_connection_and_pat_is_rejected(): void
    {
        [$managerA] = $this->createStoreManagerWithStore('pat-a@example.com', 'PAT Branch');
        $notification = new InternalMessageReceivedNotification(['conversation_id' => 1]);
        $broadcastMessage = $notification->toBroadcast($managerA);
        $this->assertSame('sync', $broadcastMessage->connection);

        $token = $managerA->createToken('scanner', ['pos:scan'])->plainTextToken;
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/staff/internal-conversations')
            ->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/staff/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => 'private-App.Models.User.'.$managerA->id,
            ])
            ->assertForbidden();
    }
}

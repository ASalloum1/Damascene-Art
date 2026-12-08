<?php

namespace Tests\Feature\Messaging;

use App\Events\CustomerSupportInboxUpdated;
use App\Events\InternalMessageSent;
use App\Events\SupportConversationUpdated;
use App\Events\SupportMessageSent;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\Auth\RevokeUserCredentials;
use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class BroadcastRevocationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private int $deviceCounter = 10;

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

    private function createOnlineManager(string $email = 'online-rev@example.com'): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '09'.random_int(10000000, 99999999),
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

    /**
     * @return array{scope: string, cookieName: string, cookieValue: string, csrf: string, key: string}
     */
    private function openRealPortalSession(User $user, string $password = 'password123'): array
    {
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('Authorization')->withoutHeader('X-XSRF-TOKEN');
        $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.'.(++$this->deviceCounter)]);
        auth()->forgetGuards();

        $scope = $user->type === 'customers' ? 'customers' : 'staff';
        $cookieName = $scope === 'customers' ? 'damascene_customer_session' : 'damascene_staff_session';
        $csrfCookie = $scope === 'customers' ? 'XSRF-CUSTOMER' : 'XSRF-STAFF';

        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/'.$scope.'/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie($cookieName, $bootstrap->getCookie($cookieName, false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie($csrfCookie, false)->getValue());

        $login = $this->postJson('/api/'.$scope.'/login', [
            'email' => $user->email,
            'password' => $password,
        ])->assertOk();

        $cookieValue = $login->getCookie($cookieName, false)->getValue();
        $csrfValue = $login->getCookie($csrfCookie, false)->getValue();
        $key = (string) $login->json('data.user.broadcast_channel_key');

        $this->assertNotSame('', $key, 'broadcast_channel_key must be returned by login');

        return [
            'scope' => $scope,
            'cookieName' => $cookieName,
            'cookieValue' => $cookieValue,
            'csrf' => $csrfValue,
            'key' => $key,
        ];
    }

    /**
     * @param  array{scope: string, cookieName: string, cookieValue: string, csrf: string, key: string}  $session
     */
    private function usePortalSession(array $session): static
    {
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('Authorization')->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();

        return $this
            ->withHeader('Origin', 'http://localhost')
            ->withCredentials()
            ->withUnencryptedCookie($session['cookieName'], $session['cookieValue'])
            ->withHeader('X-XSRF-TOKEN', $session['csrf']);
    }

    public function test_session_a_logout_and_full_revocation_durably_exclude_revoked_private_channels(): void
    {
        Event::fake([
            InternalMessageSent::class,
            SupportMessageSent::class,
            SupportConversationUpdated::class,
            CustomerSupportInboxUpdated::class,
        ]);
        Notification::fake();

        $admin = $this->createAdmin('admin-rev@example.com');
        $onlineManager = $this->createOnlineManager('online-rev@example.com');
        [$customer] = $this->createCustomer('customer-rev@example.com');

        // Open two independent staff sessions A and B for the same online manager.
        $sessionA = $this->openRealPortalSession($onlineManager);
        $sessionB = $this->openRealPortalSession($onlineManager);
        $this->assertNotSame($sessionA['key'], $sessionB['key']);

        $adminSession = $this->openRealPortalSession($admin);
        $customerSession = $this->openRealPortalSession($customer);

        // Create an internal conversation between admin and onlineManager.
        $convId = (int) $this->usePortalSession($adminSession)
            ->postJson('/api/staff/internal-conversations', [
                'recipient_user_id' => $onlineManager->id,
            ])->assertStatus(201)->json('data.conversation.id');

        // Static channel names must be denied.
        $this->usePortalSession($sessionA)
            ->postJson('/api/staff/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => "private-internal-conversations.{$convId}",
            ])->assertForbidden();

        // Session A cannot authorize Session B's channel key.
        $this->usePortalSession($sessionA)
            ->postJson('/api/staff/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => "private-internal-conversations.{$convId}.{$sessionB['key']}",
            ])->assertForbidden();

        // Session A CAN authorize its own key.
        $this->usePortalSession($sessionA)
            ->postJson('/api/staff/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => "private-internal-conversations.{$convId}.{$sessionA['key']}",
            ])->assertOk();

        // Log out Session A via the real logout endpoint.
        $this->usePortalSession($sessionA)
            ->postJson('/api/staff/logout')
            ->assertNoContent();

        // Admin sends a message: Session A must be excluded, Session B must remain included.
        $this->usePortalSession($adminSession)
            ->postJson("/api/staff/internal-conversations/{$convId}/messages", [
                'body' => 'After session A logout',
            ])->assertStatus(201);

        Event::assertDispatched(InternalMessageSent::class, function (InternalMessageSent $event) use ($convId, $sessionA, $sessionB): bool {
            $names = array_map(fn (PrivateChannel $ch): string => $ch->name, $event->broadcastOn());

            return ! in_array("private-internal-conversations.{$convId}.{$sessionA['key']}", $names, true)
                && in_array("private-internal-conversations.{$convId}.{$sessionB['key']}", $names, true);
        });

        // Notification channels for onlineManager must exclude Session A and keep Session B.
        $notifChannels = $onlineManager->fresh()->receivesBroadcastNotificationsOn();
        $this->assertNotContains("App.Models.User.{$onlineManager->id}.{$sessionA['key']}", $notifChannels);
        $this->assertContains("App.Models.User.{$onlineManager->id}.{$sessionB['key']}", $notifChannels);

        // Session A cannot reauthorize its old channel after logout.
        $this->usePortalSession($sessionA)
            ->postJson('/api/staff/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => "private-internal-conversations.{$convId}.{$sessionA['key']}",
            ])->assertUnauthorized();

        // Support conversation created proactively by Admin: conversation, customer inbox and support inbox channels.
        $supportConvId = (int) $this->usePortalSession($adminSession)
            ->postJson('/api/staff/support-conversations', [
                'customer_user_id' => $customer->id,
                'subject' => 'Proactive check',
                'body' => 'Hello customer',
            ])->assertStatus(201)->json('data.conversation.id');

        Event::assertDispatched(SupportMessageSent::class, function (SupportMessageSent $event) use ($supportConvId, $sessionA, $sessionB, $customerSession): bool {
            $names = array_map(fn (PrivateChannel $ch): string => $ch->name, $event->broadcastOn());

            return ! in_array("private-support-conversations.{$supportConvId}.{$sessionA['key']}", $names, true)
                && in_array("private-support-conversations.{$supportConvId}.{$sessionB['key']}", $names, true)
                && in_array("private-support-conversations.{$supportConvId}.{$customerSession['key']}", $names, true);
        });

        Event::assertDispatched(SupportConversationUpdated::class, function (SupportConversationUpdated $event) use ($sessionA, $sessionB): bool {
            $names = array_map(fn (PrivateChannel $ch): string => $ch->name, $event->broadcastOn());

            return ! in_array("private-support-inbox.{$sessionA['key']}", $names, true)
                && in_array("private-support-inbox.{$sessionB['key']}", $names, true);
        });

        Event::assertDispatched(CustomerSupportInboxUpdated::class, function (CustomerSupportInboxUpdated $event) use ($customerSession): bool {
            $names = array_map(fn (PrivateChannel $ch): string => $ch->name, $event->broadcastOn());

            return in_array("private-customer-support-inbox.{$customerSession['key']}", $names, true);
        });

        // Full revocation of onlineManager (password reset / disable / role change).
        app(RevokeUserCredentials::class)->revoke($onlineManager->fresh());

        $this->usePortalSession($adminSession)
            ->postJson("/api/staff/internal-conversations/{$convId}/messages", [
                'body' => 'After full revocation',
            ])->assertStatus(201);

        $latestInternalEvents = Event::dispatched(InternalMessageSent::class);
        /** @var InternalMessageSent $afterRevokeEvent */
        $afterRevokeEvent = $latestInternalEvents->last()[0];
        $afterRevokeNames = array_map(fn (PrivateChannel $ch): string => $ch->name, $afterRevokeEvent->broadcastOn());
        $this->assertNotContains("private-internal-conversations.{$convId}.{$sessionB['key']}", $afterRevokeNames);
        $this->assertContains("private-internal-conversations.{$convId}.{$adminSession['key']}", $afterRevokeNames);

        $this->assertSame([], $onlineManager->fresh()->receivesBroadcastNotificationsOn());

        $this->usePortalSession($adminSession)
            ->postJson("/api/staff/support-conversations/{$supportConvId}/messages", [
                'body' => 'Support reply after full revocation',
            ])->assertStatus(201);

        $supportEvents = Event::dispatched(SupportMessageSent::class);
        $this->assertCount(2, $supportEvents, 'The reply after revocation must dispatch its own SupportMessageSent');
        /** @var SupportMessageSent $afterRevokeSupportEvent */
        $afterRevokeSupportEvent = $supportEvents->last()[0];
        $afterRevokeSupportNames = array_map(fn (PrivateChannel $ch): string => $ch->name, $afterRevokeSupportEvent->broadcastOn());
        $this->assertNotContains("private-support-conversations.{$supportConvId}.{$sessionB['key']}", $afterRevokeSupportNames);
        $this->assertContains("private-support-conversations.{$supportConvId}.{$adminSession['key']}", $afterRevokeSupportNames);
        $this->assertContains("private-support-conversations.{$supportConvId}.{$customerSession['key']}", $afterRevokeSupportNames);

        // Session B cannot reauthorize after revocation.
        $this->usePortalSession($sessionB)
            ->postJson('/api/staff/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => "private-internal-conversations.{$convId}.{$sessionB['key']}",
            ])->assertUnauthorized();
    }

    public function test_support_message_broadcasts_on_the_customer_and_support_staff_session_channels(): void
    {
        Event::fake([
            SupportMessageSent::class,
            SupportConversationUpdated::class,
            CustomerSupportInboxUpdated::class,
        ]);
        Notification::fake();

        $admin = $this->createAdmin('admin-support-rt@example.com');
        $onlineManager = $this->createOnlineManager('online-support-rt@example.com');
        [$customer] = $this->createCustomer('customer-support-rt@example.com');

        $adminSession = $this->openRealPortalSession($admin);
        $onlineSession = $this->openRealPortalSession($onlineManager);
        $customerSession = $this->openRealPortalSession($customer);

        $conversationId = (int) $this->usePortalSession($adminSession)
            ->postJson('/api/staff/support-conversations', [
                'customer_user_id' => $customer->id,
                'subject' => 'Realtime check',
                'body' => 'Hello customer',
            ])->assertStatus(201)->json('data.conversation.id');

        $events = Event::dispatched(SupportMessageSent::class);
        $this->assertCount(1, $events);
        $names = array_map(fn (PrivateChannel $ch): string => $ch->name, $events[0][0]->broadcastOn());

        $this->assertContains("private-support-conversations.{$conversationId}.{$customerSession['key']}", $names);
        $this->assertContains("private-support-conversations.{$conversationId}.{$adminSession['key']}", $names);
        $this->assertContains("private-support-conversations.{$conversationId}.{$onlineSession['key']}", $names);

        // An internal staff conversation is not a support conversation, even with active staff sessions.
        $internalConversationId = (int) $this->usePortalSession($adminSession)
            ->postJson('/api/staff/internal-conversations', [
                'recipient_user_id' => $onlineManager->id,
            ])->assertStatus(201)->json('data.conversation.id');

        $this->assertSame([], app(BroadcastChannelGrantService::class)->supportConversationChannels($internalConversationId));
    }

    public function test_broadcast_failure_logs_exclude_raw_exception_message_per_adr_0003(): void
    {
        $loggedContexts = [];
        Log::shouldReceive('error')
            ->atLeast()
            ->once()
            ->andReturnUsing(function (string $message, array $context = []) use (&$loggedContexts): void {
                $loggedContexts[] = ['message' => $message, 'context' => $context];
            });

        $admin = $this->createAdmin('admin-log@example.com');
        $onlineManager = $this->createOnlineManager('online-log@example.com');
        $adminSession = $this->openRealPortalSession($admin);
        $this->openRealPortalSession($onlineManager);

        // Point Reverb at an unreachable port.
        config()->set('broadcasting.connections.reverb.options.host', '127.0.0.1');
        config()->set('broadcasting.connections.reverb.options.port', 1);
        Broadcast::forgetDrivers();

        $convId = (int) $this->usePortalSession($adminSession)
            ->postJson('/api/staff/internal-conversations', [
                'recipient_user_id' => $onlineManager->id,
            ])->assertStatus(201)->json('data.conversation.id');

        $this->usePortalSession($adminSession)
            ->postJson("/api/staff/internal-conversations/{$convId}/messages", [
                'body' => 'Should still commit despite broadcast error',
            ])->assertStatus(201);

        $this->assertNotEmpty($loggedContexts);
        foreach ($loggedContexts as $entry) {
            $this->assertArrayHasKey('exception_class', $entry['context']);
            $this->assertArrayHasKey('file', $entry['context']);
            $this->assertArrayHasKey('line', $entry['context']);
            $this->assertArrayNotHasKey('message', $entry['context']);
        }
    }
}

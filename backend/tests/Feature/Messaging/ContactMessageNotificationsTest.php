<?php

namespace Tests\Feature\Messaging;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Notifications\SupportMessageReceivedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * What a customer's contact message puts in the bell of the people who answer
 * it: one entry each, live, that opens the conversation (#60, ADR 0015).
 */
class ContactMessageNotificationsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $admin;

    private User $onlineManager;

    protected function setUp(): void
    {
        parent::setUp();

        Notification::fake();
        $this->admin = $this->createAdmin();
        $this->onlineManager = $this->createOnlineManager();
    }

    public function test_every_contact_message_puts_one_entry_in_each_readers_bell(): void
    {
        [$rama] = $this->createCustomer();
        [$sami] = $this->createCustomer('sami@example.com');

        $first = $this->contact($rama, 'سؤال عن الشحن', 'متى يصل طلبي؟');
        $this->assertBell([$first]);

        // The same customer writes again, then another one does, all in one day.
        $second = $this->contact($rama, 'سؤال عن التغليف', 'هل يوجد تغليف للهدايا؟');
        $third = $this->contact($sami, 'سؤال عن الشحن', 'هل توصلون إلى حلب؟');
        $this->assertBell([$third, $second, $first]);
    }

    public function test_the_same_request_sent_twice_rings_once_and_keeps_both_conversations(): void
    {
        [$rama] = $this->createCustomer();

        $first = $this->contact($rama, 'سؤال عن الشحن', 'متى يصل طلبي؟');
        $repeated = $this->contact($rama, 'سؤال عن الشحن', 'متى يصل طلبي؟');

        $this->assertNotSame($first, $repeated);
        $this->assertBell([$first]);

        // The same words later are a new message.
        $this->travel(10)->minutes();
        $later = $this->contact($rama, 'سؤال عن الشحن', 'متى يصل طلبي؟');
        $this->assertBell([$later, $first]);
    }

    /** Sends the contact form and returns the conversation it opened. */
    private function contact(User $customer, string $subject, string $message): int
    {
        $this->signInPortal($customer);

        return (int) $this->postJson('/api/customers/contact-us', ['subject' => $subject, 'message' => $message])
            ->assertCreated()
            ->json('data.conversation.id');
    }

    /** @param  list<int>  $conversations  newest first */
    private function assertBell(array $conversations): void
    {
        foreach ([[$this->admin, '/admin/'], [$this->onlineManager, '/store/']] as [$reader, $app]) {
            $rows = $this->bell($reader);

            $this->assertSame(
                array_map(fn (int $id): string => $app.'?page=messages&tab=support&conversation='.$id, $conversations),
                array_column($rows, 'link'),
            );
            $this->assertCount(count($conversations), array_filter($rows, fn (array $row): bool => $row['read'] === false));
            Notification::assertSentToTimes($reader, SupportMessageReceivedNotification::class, count($conversations));
        }
    }

    /** @return list<array<string, mixed>> */
    private function bell(User $reader): array
    {
        $this->signInPortal($reader);

        return $this->getJson($reader->type === 'admin' ? '/api/admin/notifications' : '/api/online-manager/notifications')
            ->assertOk()
            ->json('data.notifications');
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-contact@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

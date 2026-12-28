<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The staff's notifications page by page (#404): the bell asks for the newest few, the page for the rest as it is read. */
class NotificationPagesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** @return array<string, array{string}> */
    public static function roles(): array
    {
        return ['admin' => ['admin'], 'store manager' => ['store-manager'], 'online manager' => ['online-manager']];
    }

    #[DataProvider('roles')]
    public function test_the_pages_bring_every_notification_once_in_their_order(string $role): void
    {
        $this->signInAs($role);
        // Two of them came in the same second.
        $ids = array_map(fn (int $minutes): int => $this->notify($role, minutes: $minutes)->id, [50, 40, 30, 30, 20, 10, 0]);
        // Another reader's row never shows.
        $this->notify($role === 'admin' ? 'online-manager' : 'admin');

        $list = "/api/{$role}/notifications";
        $first = $this->getJson("{$list}?per_page=3")->assertOk()
            ->assertJsonPath('data.page.remaining', 4)->assertJsonPath('data.page.unread_count', 7);
        // What is read, or arrives, between two pages neither hides a row nor brings one twice.
        $this->postJson("{$list}/{$first->json('data.notifications.0.id')}/read")->assertOk();
        $this->notify($role);
        $second = $this->getJson("{$list}?per_page=3&cursor={$first->json('data.page.next_cursor')}")->assertOk()
            ->assertJsonPath('data.page.unread_count', 7)->assertJsonPath('data.page.remaining', 1);
        $third = $this->getJson("{$list}?per_page=3&cursor={$second->json('data.page.next_cursor')}")->assertOk()
            ->assertJsonPath('data.page.next_cursor', null)->assertJsonPath('data.page.remaining', 0);

        $this->assertSame(array_reverse($ids), [
            ...$first->json('data.notifications.*.id'), ...$second->json('data.notifications.*.id'), ...$third->json('data.notifications.*.id'),
        ]);

        // Without a filter the answer is the whole list, as before.
        $this->getJson($list)->assertOk()->assertJsonCount(8, 'data.notifications')->assertJsonPath('data.page', null);
    }

    public function test_reading_the_shown_ones_does_not_lower_how_many_unread_ones_follow(): void
    {
        $this->signInAs('admin');
        $ids = array_map(fn (int $minutes): int => $this->notify('admin', minutes: $minutes)->id, [50, 40, 30, 20, 10]);

        $list = '/api/admin/notifications?read=0&per_page=2';
        $first = $this->getJson($list)->assertOk()->assertJsonPath('data.page.remaining', 3);
        foreach ($first->json('data.notifications.*.id') as $id) {
            $this->postJson("/api/admin/notifications/{$id}/read")->assertOk();
        }

        $this->getJson("{$list}&cursor={$first->json('data.page.next_cursor')}")->assertOk()
            ->assertJsonPath('data.notifications.*.id', [$ids[2], $ids[1]])->assertJsonPath('data.page.remaining', 1);
    }

    public function test_the_filters_narrow_the_rows_and_the_unread_number_stays_whole(): void
    {
        $this->signInAs('admin');
        $read = $this->notify('admin', 'order', isRead: true)->id;
        $order = $this->notify('admin', 'order')->id;
        $user = $this->notify('admin', 'user')->id;
        // A type without a name of its own in the filter.
        $transfer = $this->notify('admin', 'transfer')->id;

        foreach ([
            'read=0' => [$transfer, $user, $order],
            'read=1' => [$read],
            'category=order' => [$order, $read],
            'category=order&read=0' => [$order],
            'category=other' => [$transfer],
            'category=message' => [],
        ] as $query => $expected) {
            $answer = $this->getJson("/api/admin/notifications?{$query}")->assertOk()
                ->assertJsonPath('data.page.unread_count', 3)->assertJsonPath('data.page.remaining', 0);
            $this->assertSame($expected, $answer->json('data.notifications.*.id'), $query);
        }
    }

    public function test_a_page_that_makes_no_sense_is_refused(): void
    {
        $this->signInAs('admin');
        foreach (['per_page=0' => 'per_page', 'per_page=51' => 'per_page', 'cursor=x' => 'cursor', 'read=maybe' => 'read', 'category=sales' => 'category'] as $query => $field) {
            $this->getJson("/api/admin/notifications?{$query}")->assertUnprocessable()->assertJsonValidationErrors($field);
        }
    }

    private function signInAs(string $role): void
    {
        $this->signInPortal(match ($role) {
            'admin' => $this->createAdmin(),
            'store-manager' => $this->createStoreManagerWithStore()[0],
            'online-manager' => $this->createOnlineManager(),
        });
    }

    private function createOnlineManager(): User
    {
        $user = User::factory()->create(['type' => 'online-manager', 'status' => 'active', 'password' => 'password123']);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    private function notify(string $audience, string $type = 'order', int $minutes = 0, bool $isRead = false): SystemNotification
    {
        $row = SystemNotification::query()->create([
            'audience' => $audience, 'store_id' => $audience === 'store-manager' ? Store::query()->whereNotNull('store_manager_id')->value('id') : null,
            'type' => $type, 'title' => 'طلب جديد', 'description' => 'وصل طلب جديد.', 'is_read' => $isRead,
        ]);
        $row->setCreatedAt(now()->subMinutes($minutes)->startOfSecond())->save();

        return $row;
    }
}

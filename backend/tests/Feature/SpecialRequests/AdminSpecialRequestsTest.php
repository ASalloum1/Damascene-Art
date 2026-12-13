<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #258: custom orders reach the admin alone, on the board's routes. The online and
 * branch managers' `messages` routes no longer carry them.
 */
class AdminSpecialRequestsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_lists_and_opens_a_custom_order_with_every_field(): void
    {
        [$customerUser] = $this->createCustomer('board-customer@example.com');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Copper Tray');
        $this->signInPortal($customerUser);
        $id = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [
                ['product_id' => $product->id, 'quantity' => 3, 'description' => 'Engrave the family name'],
                ['product_id' => null, 'quantity' => 1, 'description' => 'A matching coaster set'],
            ],
            'budget' => 320,
        ])->assertCreated()->json('data.special_order.id');

        $this->signInPortal($this->createAdmin());

        $this->getJson('/api/admin/special-requests')
            ->assertOk()
            ->assertJsonCount(1, 'data.requests')
            ->assertJsonPath('data.requests.0.id', $id)
            ->assertJsonPath('data.requests.0.type', 'custom')
            ->assertJsonPath('data.requests.0.status', 'new')
            ->assertJsonPath('data.requests.0.unread', true);

        $this->getJson("/api/admin/special-requests/{$id}")
            ->assertOk()
            ->assertJsonPath('data.request.id', $id)
            ->assertJsonPath('data.request.customer.name', 'Rama Ali')
            ->assertJsonPath('data.request.customer.email', 'board-customer@example.com')
            ->assertJsonPath('data.request.customer.phone', '0999000003')
            ->assertJsonPath('data.request.budget', 320)
            ->assertJsonPath('data.request.items.0.product.id', $product->id)
            ->assertJsonPath('data.request.items.0.product.name', 'Copper Tray')
            ->assertJsonPath('data.request.items.0.product.image_url', '/storage/mosaic-mirror.jpg')
            ->assertJsonPath('data.request.items.0.quantity', 3)
            ->assertJsonPath('data.request.items.0.description', 'Engrave the family name')
            ->assertJsonPath('data.request.items.1.product', null)
            ->assertJsonPath('data.request.items.1.description', 'A matching coaster set')
            ->assertJsonPath('data.request.decision', null)
            ->assertJsonPath('data.request.legacy', null);
    }

    public function test_a_legacy_single_field_request_shows_on_the_board_as_one_other_line(): void
    {
        [, $customer] = $this->createCustomer('legacy-customer@example.com');
        $legacy = SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'category' => 'نحاسيات',
            'variants' => 'Blue, Gold',
            'pudget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => 'special-orders/old.jpg',
            'status' => 'closed',
            'is_read' => true,
            'reply' => 'We called the customer.',
        ]);

        $this->signInPortal($this->createAdmin());

        $this->getJson("/api/admin/special-requests/{$legacy->id}")
            ->assertOk()
            ->assertJsonPath('data.request.type', 'custom')
            // «مغلق» stays its own end, apart from «مرفوض» (owner, 11 Dec 2026).
            ->assertJsonPath('data.request.status', 'closed')
            ->assertJsonPath('data.request.customer_status', 'closed')
            ->assertJsonPath('data.request.decision.kind', 'closed')
            // Closed before #258: no date.
            ->assertJsonPath('data.request.decision.at', null)
            ->assertJsonPath('data.request.unread', false)
            ->assertJsonPath('data.request.budget', 250)
            ->assertJsonPath('data.request.photo_url', '/storage/special-orders/old.jpg')
            ->assertJsonPath('data.request.reply', 'We called the customer.')
            ->assertJsonCount(1, 'data.request.items')
            ->assertJsonPath('data.request.items.0.product', null)
            ->assertJsonPath('data.request.items.0.quantity', 1)
            ->assertJsonPath('data.request.items.0.description', 'Custom handcrafted mirror frame')
            ->assertJsonPath('data.request.legacy.category', 'نحاسيات')
            ->assertJsonPath('data.request.legacy.variants', 'Blue, Gold');
    }

    /**
     * «مغلق»: the inquiry ended, or the customer chose not to continue, before acceptance.
     * «مرفوض»: the store declined the order. Neither reads as the other.
     */
    public function test_closed_and_rejected_are_separate_ends(): void
    {
        [, $customer] = $this->createCustomer('ends-customer@example.com');
        $admin = $this->createAdmin();
        $order = fn (array $fields) => SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'pudget' => 100,
            'description' => 'Box',
            'is_read' => true,
        ] + $fields)->id;

        $arabicClosed = $order(['status' => 'مغلق']);
        $closedWithNote = $order(['status' => 'closed', 'decided_at' => now(), 'decided_by' => $admin->id, 'decision_reason' => 'The customer chose not to go on']);
        $rejected = $order(['status' => 'rejected', 'decided_at' => now(), 'decided_by' => $admin->id, 'decision_reason' => 'Not in our range']);

        $this->signInPortal($admin);

        $this->getJson("/api/admin/special-requests/{$arabicClosed}")
            ->assertOk()
            ->assertJsonPath('data.request.status', 'closed')
            ->assertJsonPath('data.request.customer_status', 'closed')
            ->assertJsonPath('data.request.decision.kind', 'closed')
            ->assertJsonPath('data.request.decision.at', null);

        $closed = $this->getJson("/api/admin/special-requests/{$closedWithNote}")
            ->assertOk()
            ->assertJsonPath('data.request.status', 'closed')
            ->assertJsonPath('data.request.decision.kind', 'closed')
            ->assertJsonPath('data.request.decision.reason', 'The customer chose not to go on')
            ->assertJsonPath('data.request.decision.price', null);
        $this->assertNotNull($closed->json('data.request.decision.at'));

        $this->getJson("/api/admin/special-requests/{$rejected}")
            ->assertOk()
            ->assertJsonPath('data.request.status', 'rejected')
            ->assertJsonPath('data.request.customer_status', 'rejected')
            ->assertJsonPath('data.request.decision.kind', 'rejected')
            ->assertJsonPath('data.request.decision.reason', 'Not in our range');
    }

    public function test_admin_marks_a_request_read_and_unread(): void
    {
        [, $customer] = $this->createCustomer('read-customer@example.com');
        $order = SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'pudget' => 100,
            'description' => 'Box',
            'status' => 'new',
            'is_read' => false,
        ]);
        $this->signInPortal($this->createAdmin());

        $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => true])
            ->assertOk()
            ->assertJsonPath('data.request.unread', false);
        $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => false])
            ->assertOk()
            ->assertJsonPath('data.request.unread', true);
        $this->patchJson("/api/admin/special-requests/{$order->id}/read", [])
            ->assertStatus(422);
        $this->getJson('/api/admin/special-requests/999999')->assertNotFound();
    }

    public function test_online_and_branch_managers_get_403_on_the_admin_routes(): void
    {
        [, $customer] = $this->createCustomer('forbidden-customer@example.com');
        $order = SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'pudget' => 100,
            'description' => 'Box',
            'status' => 'new',
        ]);
        [$branchManager] = $this->createStoreManagerWithStore('branch-403@example.com');

        foreach ([$this->createOnlineManager(), $branchManager] as $staff) {
            $this->signInPortal($staff);
            $this->getJson('/api/admin/special-requests')->assertForbidden();
            $this->getJson("/api/admin/special-requests/{$order->id}")->assertForbidden();
            $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => true])->assertForbidden();
        }
        $this->assertDatabaseHas('special_orders', ['id' => $order->id, 'is_read' => false]);
    }

    public function test_messages_routes_no_longer_carry_custom_orders(): void
    {
        [, $customer] = $this->createCustomer('messages-customer@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->first();
        $order = SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'store_id' => $onlineStore?->id,
            'category' => 'Furniture',
            'pudget' => 500,
            'description' => 'Custom console table',
            'status' => 'new',
        ]);

        $this->signInPortal($this->createAdmin());
        $this->getJson('/api/admin/messages')
            ->assertOk()
            ->assertJsonMissing(['kind' => 'special-order']);
        $this->postJson("/api/admin/messages/special-order/{$order->id}/status", ['status' => 'replied'])
            ->assertNotFound();

        $this->signInPortal($this->createOnlineManager());
        $this->getJson('/api/online-manager/messages')
            ->assertOk()
            ->assertJsonMissing(['kind' => 'special-order']);
        $this->postJson("/api/online-manager/messages/special-order/{$order->id}/status", ['status' => 'replied'])
            ->assertNotFound();

        $this->assertDatabaseHas('special_orders', ['id' => $order->id, 'status' => 'new']);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-requests@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

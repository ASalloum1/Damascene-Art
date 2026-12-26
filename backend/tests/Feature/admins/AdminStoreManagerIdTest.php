<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Cart;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\ReadsManagerAssignments;
use Tests\TestCase;

/**
 * POST /api/admin/stores takes manager_id = store_managers.id, which differs
 * from users.id. The admin user and store lists expose it so the panel can
 * send the right value.
 */
class AdminStoreManagerIdTest extends TestCase
{
    use CreatesPortalFixtures;
    use ReadsManagerAssignments;
    use RefreshDatabase;

    public function test_branch_visit_details_follow_the_new_branch_when_assigning_a_manager(): void
    {
        $admin = $this->createAdmin();
        [, $manager, $previous] = $this->createStoreManagerWithStore();
        $this->signInPortal($admin);
        $visit = [
            'lat' => 33.512345, 'lng' => 36.301234, 'opens' => '08:30', 'closes' => '17:45',
            'off' => [6, 0], 'name_en' => 'Souq', 'address_en' => 'Old City', 'description_en' => "Brass\nand wood",
        ];

        $id = $this->postJson('/api/admin/stores', [
            'name' => 'السوق', 'manager_id' => $manager->id, 'status' => 'active', 'visit' => $visit,
        ])->assertCreated()->assertJsonPath('data.store.visit', $visit)->json('data.store.id');

        $this->getJson('/api/admin/stores/'.$id)->assertOk()
            ->assertJsonPath('data.store.visit', $visit)
            ->assertJsonPath('data.store.manager.store_manager_id', $manager->id);
        $this->getJson('/api/admin/stores')->assertOk()
            ->assertJsonPath('data.stores.0.id', $id)
            ->assertJsonPath('data.stores.0.has_location', true)
            ->assertJsonPath('data.stores.0.visit', $visit);
        $this->getJson('/api/admin/stores/'.$previous->id)->assertOk()
            ->assertJsonPath('data.store.manager', null)
            ->assertJsonPath('data.store.has_location', false);
    }

    public function test_user_and_store_lists_expose_the_store_manager_id_used_to_create_stores(): void
    {
        $adminUser = User::query()->create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'email' => 'admin@example.com',
            'password' => 'password123',
            'type' => 'admin',
            'status' => 'active',
        ]);
        Admin::query()->create(['user_id' => $adminUser->id]);

        // Two managers, so users.id and store_managers.id cannot line up.
        $managers = collect(['one', 'two'])->map(function (string $suffix): array {
            $user = User::query()->create([
                'first_name' => 'Store',
                'last_name' => 'Manager '.$suffix,
                'email' => "manager-{$suffix}@example.com",
                'password' => 'password123',
                'type' => 'store-manager',
                'status' => 'active',
            ]);

            return [$user, StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active'])];
        });
        [$secondUser, $secondManager] = $managers[1];
        $this->assertNotSame($secondUser->id, $secondManager->id);

        $this->signInPortal($adminUser);

        $this->getJson('/api/admin/users?role=store-manager')
            ->assertOk()
            ->assertJsonFragment([
                'email' => $secondUser->email,
                'store_manager_id' => $secondManager->id,
            ]);

        $this->getJson('/api/admin/users?role=admin')
            ->assertOk()
            ->assertJsonPath('data.users.0.store_manager_id', null);

        $this->postJson('/api/admin/stores', [
            'name' => 'Old City Workshop',
            'manager_id' => $secondManager->id,
            'status' => 'active',
        ])->assertCreated();

        $store = Store::query()->where('name', 'Old City Workshop')->firstOrFail();
        $this->assertSame($secondManager->id, $store->store_manager_id);

        $this->getJson('/api/admin/stores')
            ->assertOk()
            ->assertJsonFragment([
                'id' => $secondUser->id,
                'store_manager_id' => $secondManager->id,
                'email' => $secondUser->email,
            ]);
    }

    /**
     * #331: each card reads its own branch and the current site month only; a branch without a
     * manager shows no manager and zero staff (employees_count = a linked manager).
     */
    public function test_store_list_and_details_keep_two_branches_and_two_months_apart(): void
    {
        $this->travelTo(Carbon::parse('2026-11-30 22:30:00 UTC'));
        $admin = $this->createAdmin();
        [, $customer] = $this->createCustomer();
        [, $storeManager, $managed] = $this->createStoreManagerWithStore('managed@example.com', 'Managed Branch');
        $this->createProduct($managed, 'Managed Mirror');
        $unmanaged = Store::query()->create(['name' => 'Unmanaged Branch', 'status' => 'disabled']);
        $this->createProduct($unmanaged, 'Unmanaged Lamp');
        $this->createProduct($unmanaged, 'Unmanaged Tray');

        // Site month starts 2026-11-30 21:00 UTC (Damascus, UTC+3).
        foreach ([
            [$managed, 'M-NOV', '15.00', '2026-11-30 20:59:59'],
            [$managed, 'M-DEC', '40.00', '2026-11-30 21:00:00'],
            [$unmanaged, 'U-NOV', '5.00', '2026-11-15 10:00:00'],
            [$unmanaged, 'U-DEC', '70.00', '2026-11-30 21:30:00'],
            [$unmanaged, 'U-JAN', '90.00', '2026-12-31 21:00:00'],
        ] as [$branch, $number, $amount, $instant]) {
            $order = Cart::query()->create([
                'customer_id' => $customer->id,
                'status' => 'completed',
                'order_number' => $number,
                'payment_method' => 'cash_on_delivery',
                'total_price_before_coupon' => $amount,
                'total_price_after_coupon' => $amount,
                'placed_at' => Carbon::parse($instant, 'UTC'),
            ]);
            ProductCart::query()->create([
                'cart_id' => $order->id,
                'count' => 1,
                'sum_price' => $amount,
                'product_snapshot' => ['store_id' => $branch->id, 'store' => ['id' => $branch->id, 'name' => $branch->name]],
            ]);
        }

        $this->signInPortal($admin);
        $list = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->keyBy('id');

        $this->assertSame(['Unmanaged Branch', 'Managed Branch'], $list->pluck('name')->all(), 'Only the two physical branches are listed.');
        foreach ([
            $managed->id => ['manager' => $storeManager->id, 'products' => 1, 'orders' => 2, 'revenue' => 40, 'staff' => 1, 'status' => 'active'],
            $unmanaged->id => ['manager' => null, 'products' => 2, 'orders' => 3, 'revenue' => 70, 'staff' => 0, 'status' => 'disabled'],
        ] as $id => $expected) {
            $detail = $this->getJson('/api/admin/stores/'.$id)->assertOk()->json('data.store');
            foreach ([$list[$id], $detail] as $read) {
                $this->assertSame($expected['manager'], $read['manager']['store_manager_id'] ?? null);
                $this->assertSame($expected['products'], $read['products_count']);
                $this->assertSame($expected['orders'], $read['orders_count']);
                $this->assertEquals($expected['revenue'], $read['monthly_revenue']);
                $this->assertSame($expected['staff'], $read['employees_count']);
                $this->assertSame($expected['status'], $read['status']);
            }
        }
    }

    /** #404: a branch shows how many online orders wait for it to hand over their pieces. */
    public function test_a_branch_counts_the_online_orders_that_wait_for_its_pieces(): void
    {
        $admin = $this->createAdmin();
        [, $customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore('waiting@example.com', 'Waiting Branch');
        $other = Store::query()->create(['name' => 'Other Branch', 'status' => 'active']);
        $order = function (string $number, string $status, array $allocations) use ($customer): void {
            $cart = Cart::query()->create(['customer_id' => $customer->id, 'status' => $status, 'order_number' => $number, 'placed_at' => now(), 'total_price_after_coupon' => 10]);
            foreach ($allocations as [$store, $state]) {
                ProductCart::query()->create(['cart_id' => $cart->id, 'count' => 1, 'sum_price' => 10])
                    ->allocations()->create(['store_id' => $store->id, 'quantity' => 1, 'fulfillment_status' => $state]);
            }
        };
        // Two pieces of one order are one order.
        $order('W-1', 'pending', [[$branch, 'reserved'], [$branch, 'reserved'], [$other, 'in_transit']]);
        $order('W-2', 'processing', [[$branch, 'reserved']]);
        $order('W-3', 'processing', [[$branch, 'in_transit'], [$other, 'reserved']]);
        $order('W-4', 'cancelled', [[$branch, 'reserved']]);

        $this->signInPortal($admin);
        $list = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->keyBy('id');

        $this->assertSame(2, $list[$branch->id]['orders_to_prepare_count']);
        $this->assertSame(1, $list[$other->id]['orders_to_prepare_count']);
    }

    /**
     * #331: the store form creates a branch and edits every field; manager_id is the
     * store_managers id, and fresh reads of the store and of the manager agree.
     */
    public function test_store_form_creates_and_edits_a_branch_and_fresh_reads_agree(): void
    {
        $admin = $this->createAdmin();
        // A customer first, so users.id and store_managers.id differ for both managers.
        $this->createCustomer();
        [$firstUser, $firstManager] = $this->createStoreManagerWithStore('first@example.com', 'First Branch');
        $firstManager->store()->update(['store_manager_id' => null]);
        $secondUser = User::query()->create([
            'first_name' => 'Second',
            'last_name' => 'Manager',
            'email' => 'second@example.com',
            'password' => 'password123',
            'type' => 'store-manager',
            'status' => 'active',
        ]);
        $secondManager = StoreManager::query()->create(['user_id' => $secondUser->id, 'status' => 'active']);
        $this->assertNotSame($secondUser->id, $secondManager->id);
        $this->signInPortal($admin);

        $id = $this->postJson('/api/admin/stores', [
            'name' => 'Souq Branch',
            'description' => 'Brass and mosaic',
            'manager_id' => $firstManager->id,
            'email' => 'souq@example.com',
            'phone' => '0112222333',
            'address' => 'Al-Hamidiyah Souq',
            'status' => 'active',
        ])->assertCreated()
            ->assertJsonPath('data.store.manager.store_manager_id', $firstManager->id)
            ->json('data.store.id');

        $this->putJson('/api/admin/stores/'.$id, [
            'name' => 'Souq Branch East',
            'description' => 'Brass only',
            'manager_id' => $secondManager->id,
            'email' => 'east@example.com',
            'phone' => '0114444555',
            'address' => 'Bab Sharqi',
            'status' => 'disabled',
        ])->assertOk();

        $expected = [
            'name' => 'Souq Branch East',
            'description' => 'Brass only',
            'email' => 'east@example.com',
            'phone' => '0114444555',
            'address' => 'Bab Sharqi',
            'status' => 'disabled',
        ];
        $detail = $this->getJson('/api/admin/stores/'.$id)->assertOk()->json('data.store');
        $listed = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->firstWhere('id', $id);
        foreach ([$detail, $listed] as $read) {
            $this->assertSame($expected, array_intersect_key($read, $expected));
            $this->assertSame($secondManager->id, $read['manager']['store_manager_id']);
            $this->assertSame($secondUser->id, $read['manager']['id']);
        }
        // The branch shows on the new manager, among the user form's branch options.
        $this->getJson('/api/admin/users/'.$secondUser->id)->assertOk()
            ->assertJsonPath('data.user.store.id', $id)
            ->assertJsonPath('data.user.store.name', 'Souq Branch East');
    }

    /**
     * #331 (Q5): the Online store and the central warehouse are not branches, so the
     * single-store routes answer as for a missing store and change nothing.
     */
    public function test_single_store_routes_answer_404_for_the_online_store_and_the_warehouse(): void
    {
        $admin = $this->createAdmin();
        [, $storeManager] = $this->createStoreManagerWithStore();
        $this->signInPortal($admin);

        foreach (['online-store', 'central-warehouse'] as $key) {
            $store = Store::query()->where('system_key', $key)->firstOrFail();
            $before = $store->only(['name', 'status', 'store_manager_id', 'phone', 'kind']);

            $this->getJson('/api/admin/stores/'.$store->id)
                ->assertNotFound()->assertExactJson(['message' => 'Store not found.']);
            $this->putJson('/api/admin/stores/'.$store->id, [
                'name' => 'Taken over',
                'manager_id' => $storeManager->id,
                'phone' => '0100000000',
                'status' => 'disabled',
            ])->assertNotFound()->assertExactJson(['message' => 'Store not found.']);
            $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'disabled'])
                ->assertNotFound()->assertExactJson(['message' => 'Store not found.']);

            $this->assertSame($before, $store->fresh()->only(['name', 'status', 'store_manager_id', 'phone', 'kind']));
        }
    }

    /**
     * #335: one physical branch per manager. Choosing a manager in the store form (create or edit, manager_id =
     * store_managers.id, unlike users.id) frees the branch that manager ran before; the branch's old manager keeps
     * the account without a branch, and the other branches stay.
     */
    public function test_store_form_assignment_frees_the_managers_previous_branch(): void
    {
        $admin = $this->createAdmin();
        $this->createCustomer();
        [$mover, $moverManager, $first] = $this->createStoreManagerWithStore('mover@example.com', 'First Branch');
        [$replaced, , $second] = $this->createStoreManagerWithStore('replaced@example.com', 'Second Branch');
        [$other, , $otherBranch] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $this->assertNotSame($mover->id, $moverManager->id);
        $this->signInPortal($admin);

        $this->putJson("/api/admin/stores/{$second->id}", ['manager_id' => $moverManager->id])->assertOk()
            ->assertJsonPath('data.store.manager.id', $mover->id)
            ->assertJsonPath('data.store.manager.store_manager_id', $moverManager->id);
        $this->assertAssignments(
            [$mover->id => $second->id, $replaced->id => null, $other->id => $otherBranch->id],
            [$first->id => null, $second->id => $mover->id, $otherBranch->id => $other->id],
        );

        $created = $this->postJson('/api/admin/stores', ['name' => 'Third Branch', 'manager_id' => $moverManager->id, 'status' => 'active'])
            ->assertCreated()->json('data.store.id');
        $this->assertAssignments(
            [$mover->id => $created, $replaced->id => null, $other->id => $otherBranch->id],
            [$first->id => null, $second->id => null, $created => $mover->id, $otherBranch->id => $other->id],
        );
        $this->getJson("/api/admin/users/{$replaced->id}")->assertOk()->assertJsonPath('data.user.role', 'store-manager');
    }

    /**
     * #335 (Q3): the store form takes only a store manager's record. The online manager, a former store manager
     * and a missing record are refused on `manager_id` with nothing changed; a disabled store manager is allowed.
     */
    public function test_store_form_refuses_a_manager_record_that_is_not_a_store_manager(): void
    {
        $admin = $this->createAdmin();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Kept Branch');
        [$demoted, $demotedManager] = $this->createStoreManagerWithStore('demoted@example.com', 'Demoted Branch');
        $this->signInPortal($admin);
        $online = $this->createUserThroughApi('online@example.com', 'online-manager');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->putJson("/api/admin/users/{$demoted->id}", ['role' => 'customers'])->assertOk();
        $stores = Store::query()->count();

        foreach (['online manager' => $online['store_manager_id'], 'former store manager' => $demotedManager->id, 'missing' => 999999] as $case => $managerId) {
            $this->postJson('/api/admin/stores', ['name' => "Refused {$case}", 'manager_id' => $managerId, 'status' => 'active'])
                ->assertUnprocessable()->assertJsonValidationErrors(['manager_id']);
            $this->putJson("/api/admin/stores/{$branch->id}", ['name' => 'Renamed', 'manager_id' => $managerId])
                ->assertUnprocessable()->assertJsonValidationErrors(['manager_id']);

            $this->assertSame($stores, Store::query()->count(), $case);
            $this->getJson("/api/admin/stores/{$branch->id}")->assertOk()->assertJsonPath('data.store.name', 'Kept Branch');
            $this->assertAssignments(
                [$branchManager->id => $branch->id, $online['id'] => $onlineStore->id, $demoted->id => null],
                [$branch->id => $branchManager->id],
            );
        }

        $disabled = $this->createUserThroughApi('disabled@example.com', 'store-manager', ['status' => 'disabled']);
        $this->putJson("/api/admin/stores/{$branch->id}", ['manager_id' => $disabled['store_manager_id']])->assertOk();
        $this->assertAssignments([$disabled['id'] => $branch->id, $branchManager->id => null], [$branch->id => $disabled['id']]);
    }

    /**
     * Review S1: the store form checks the manager's role inside its write, under a lock on the manager's account.
     * Another admin's role change that lands after the request arrived (here, as the store write begins) makes the
     * chosen manager the online manager; the store form must then refuse on `manager_id` instead of binding that
     * account to a branch and freeing the Online store.
     */
    public function test_store_form_rechecks_the_managers_role_inside_its_write(): void
    {
        $admin = $this->createAdmin();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Kept Branch');
        $this->signInPortal($admin);
        $racing = $this->createUserThroughApi('racing@example.com', 'store-manager');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $stores = Store::query()->count();

        // Another admin's role change commits just before the store service opens its write (not before the
        // session middleware's own transactions), so the write must see it.
        $pending = null;
        DB::connection()->beforeStartingTransaction(function () use (&$pending): void {
            $inStoreWrite = collect(debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS))
                ->contains(fn (array $frame): bool => ($frame['class'] ?? null) === BackofficeService::class
                    && in_array($frame['function'], ['createStore', 'updateStore'], true));
            if ($pending !== null && $inStoreWrite) {
                $userId = $pending;
                $pending = null;
                app(BackofficeService::class)->updateUser($userId, ['role' => 'online-manager']);
            }
        });
        $unchanged = fn () => $this->assertAssignments(
            [$racing['id'] => $onlineStore->id, $branchManager->id => $branch->id],
            [$branch->id => $branchManager->id],
        );

        $pending = $racing['id'];
        $this->postJson('/api/admin/stores', ['name' => 'Raced Branch', 'manager_id' => $racing['store_manager_id'], 'status' => 'active'])
            ->assertUnprocessable()->assertJsonValidationErrors(['manager_id']);
        $this->assertNull($pending, 'the role change ran');
        $this->assertSame($stores, Store::query()->count());
        $unchanged();

        $this->putJson("/api/admin/users/{$racing['id']}", ['role' => 'store-manager'])->assertOk();
        $pending = $racing['id'];
        $this->putJson("/api/admin/stores/{$branch->id}", ['name' => 'Renamed', 'manager_id' => $racing['store_manager_id']])
            ->assertUnprocessable()->assertJsonValidationErrors(['manager_id']);
        $this->assertNull($pending, 'the role change ran');
        $this->getJson("/api/admin/stores/{$branch->id}")->assertOk()->assertJsonPath('data.store.name', 'Kept Branch');
        $unchanged();
    }
}

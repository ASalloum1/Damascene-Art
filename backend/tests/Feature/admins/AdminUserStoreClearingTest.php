<?php

namespace Tests\Feature\admins;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\ReadsManagerAssignments;
use Tests\TestCase;

/**
 * #243: «بدون متجر» and a cleared phone in Admin user and store management are saved,
 * while a field the request leaves out keeps its value.
 */
class AdminUserStoreClearingTest extends TestCase
{
    use CreatesPortalFixtures;
    use ReadsManagerAssignments;
    use RefreshDatabase;

    public function test_branch_visit_edits_keep_omitted_fields_and_allow_explicit_clears(): void
    {
        $admin = $this->createAdmin();
        [, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($admin);
        $url = '/api/admin/stores/'.$store->id;
        $visit = [
            'lat' => 0, 'lng' => -180, 'opens' => '09:00', 'closes' => '19:30', 'off' => [],
            'name_en' => 'Market', 'address_en' => 'Old City', 'description_en' => 'Woodwork',
        ];
        $this->putJson($url, ['visit' => $visit])->assertOk()
            ->assertJsonPath('data.store.has_location', true)
            ->assertJsonPath('data.store.visit', $visit);

        $this->putJson($url, ['visit' => ['closes' => '15:30', 'name_en' => '']])->assertOk();
        $this->postJson($url.'/status', ['status' => 'disabled'])->assertOk();
        $this->getJson($url)->assertOk()
            ->assertJsonPath('data.store.visit', [...$visit, 'closes' => '15:30', 'name_en' => null]);

        $this->putJson($url, ['visit' => [
            'lat' => null, 'lng' => null, 'address_en' => null, 'description_en' => '',
        ]])->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('data.store.visit', [
            'lat' => null, 'lng' => null, 'opens' => '09:00', 'closes' => '15:30', 'off' => [],
            'name_en' => null, 'address_en' => null, 'description_en' => null,
        ]);
        $this->getJson('/api/admin/stores')->assertOk()->assertJsonPath('data.stores.0.has_location', false);
    }

    public function test_admin_clears_a_users_phone_and_store_and_omitted_fields_keep_their_values(): void
    {
        $admin = $this->createAdmin();
        [$manager, $storeManager, $store] = $this->createStoreManagerWithStore('branch@example.com', 'Clearing Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/users/'.$manager->id, [
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'email' => 'branch@example.com',
            'phone' => '',
            'role' => 'store-manager',
            'status' => 'active',
            'store_id' => null,
        ])->assertOk()
            ->assertJsonPath('data.user.phone', null)
            ->assertJsonPath('data.user.store', null);

        $this->getJson('/api/admin/users/'.$manager->id)->assertOk()
            ->assertJsonPath('data.user.phone', null)
            ->assertJsonPath('data.user.store', null)
            ->assertJsonPath('data.user.address', 'Damascus');
        $this->assertNull($store->fresh()->store_manager_id);

        // A request without these keys changes nothing else.
        $this->putJson('/api/admin/users/'.$manager->id, ['first_name' => 'Renamed'])->assertOk()
            ->assertJsonPath('data.user.address', 'Damascus');
    }

    public function test_choosing_another_store_moves_the_manager_instead_of_keeping_both(): void
    {
        $admin = $this->createAdmin();
        [$manager, $storeManager, $first] = $this->createStoreManagerWithStore('branch@example.com', 'First Branch');
        [, , $second] = $this->createStoreManagerWithStore('other@example.com', 'Second Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/users/'.$manager->id, [
            'role' => 'store-manager',
            'store_id' => $second->id,
        ])->assertOk()->assertJsonPath('data.user.store.id', $second->id);

        $this->assertNull($first->fresh()->store_manager_id);
        $this->assertSame($storeManager->id, $second->fresh()->store_manager_id);
    }

    public function test_admin_clears_a_stores_phone_and_a_status_change_keeps_its_contact_details(): void
    {
        $admin = $this->createAdmin();
        [, $storeManager, $store] = $this->createStoreManagerWithStore('branch@example.com', 'Clearing Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/stores/'.$store->id, [
            'name' => 'Clearing Branch',
            'description' => null,
            'manager_id' => $storeManager->id,
            'email' => 'store@example.com',
            'phone' => '',
            'address' => 'Damascus',
            'status' => 'active',
        ])->assertOk()
            ->assertJsonPath('data.store.phone', null)
            ->assertJsonPath('data.store.description', null);

        $this->getJson('/api/admin/stores/'.$store->id)->assertOk()
            ->assertJsonPath('data.store.phone', null)
            ->assertJsonPath('data.store.email', 'store@example.com');

        // The status toggle sends only `status`; it must not wipe the other fields.
        $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'disabled'])->assertOk();
        $fresh = Store::query()->findOrFail($store->id);
        $this->assertSame('store@example.com', $fresh->email);
        $this->assertSame('Damascus', $fresh->address);
        $this->assertNull($fresh->phone);
    }

    /**
     * #331: an edit that leaves fields out keeps them, and a cleared phone stays empty on
     * the next read of the store and of the list (the edit form reopens from these reads).
     */
    public function test_store_edit_keeps_fields_it_leaves_out_and_a_cleared_phone_stays_empty(): void
    {
        $admin = $this->createAdmin();
        [, $storeManager, $store] = $this->createStoreManagerWithStore('branch@example.com', 'Partial Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/stores/'.$store->id, ['phone' => null])->assertOk();
        $this->putJson('/api/admin/stores/'.$store->id, ['name' => 'Partial Branch Renamed'])->assertOk();

        $expected = [
            'name' => 'Partial Branch Renamed',
            'description' => 'Flagship handcrafted branch',
            'email' => 'store@example.com',
            'phone' => null,
            'address' => 'Damascus',
            'status' => 'active',
        ];
        $detail = $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store');
        $listed = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->firstWhere('id', $store->id);
        foreach ([$detail, $listed] as $read) {
            $this->assertSame($expected, array_intersect_key($read, $expected));
            $this->assertSame($storeManager->id, $read['manager']['store_manager_id']);
        }
    }

    /**
     * #335: a store manager is created with a branch or «بدون متجر»; a new manager created for a branch that
     * has one replaces the old manager, who keeps the account but loses the branch. Other branches stay.
     */
    public function test_a_new_store_manager_takes_a_free_branch_or_replaces_the_branchs_manager(): void
    {
        $admin = $this->createAdmin();
        [$old, , $taken] = $this->createStoreManagerWithStore('old@example.com', 'Taken Branch');
        [$other, , $otherBranch] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $free = Store::query()->create(['name' => 'Free Branch', 'status' => 'active']);
        $this->signInPortal($admin);

        $none = $this->createUserThroughApi('none@example.com', 'store-manager');
        $this->assertNull($none['store']);
        $fresh = $this->createUserThroughApi('fresh@example.com', 'store-manager', ['store_id' => $free->id]);
        $this->assertSame($free->id, $fresh['store']['id']);
        $this->assertAssignments(
            [$old->id => $taken->id, $none['id'] => null, $fresh['id'] => $free->id, $other->id => $otherBranch->id],
            [$taken->id => $old->id, $free->id => $fresh['id'], $otherBranch->id => $other->id],
        );

        $replacement = $this->createUserThroughApi('replacement@example.com', 'store-manager', ['store_id' => $taken->id]);
        $this->assertAssignments(
            [$old->id => null, $replacement['id'] => $taken->id, $fresh['id'] => $free->id, $other->id => $otherBranch->id],
            [$taken->id => $replacement['id'], $free->id => $fresh['id'], $otherBranch->id => $other->id],
        );
        $this->getJson("/api/admin/users/{$old->id}")->assertOk()
            ->assertJsonPath('data.user.role', 'store-manager')
            ->assertJsonPath('data.user.status', 'active');
    }

    /**
     * #335: moving a manager from the user form frees the branch it left; an edit that leaves `store_id` out keeps
     * the branch, and an explicit «بدون متجر» (null) frees it.
     */
    public function test_a_manager_moves_between_branches_and_only_an_explicit_null_frees_the_branch(): void
    {
        $admin = $this->createAdmin();
        $first = Store::query()->create(['name' => 'First Branch', 'status' => 'active']);
        $second = Store::query()->create(['name' => 'Second Branch', 'status' => 'active']);
        $this->signInPortal($admin);
        $manager = $this->createUserThroughApi('mover@example.com', 'store-manager', ['store_id' => $first->id]);

        $this->putJson("/api/admin/users/{$manager['id']}", ['role' => 'store-manager', 'store_id' => $second->id])->assertOk();
        $this->assertAssignments([$manager['id'] => $second->id], [$first->id => null, $second->id => $manager['id']]);

        $this->putJson("/api/admin/users/{$manager['id']}", ['first_name' => 'Kept', 'role' => 'store-manager'])->assertOk();
        $this->assertAssignments([$manager['id'] => $second->id], [$first->id => null, $second->id => $manager['id']]);

        $this->putJson("/api/admin/users/{$manager['id']}", ['store_id' => null])->assertOk();
        $this->assertAssignments([$manager['id'] => null], [$first->id => null, $second->id => null]);
        $this->getJson("/api/admin/users/{$manager['id']}")->assertOk()->assertJsonPath('data.user.first_name', 'Kept');
    }

    /** #335: a store manager whose role changes to stores manager or customer no longer holds the branch. */
    public function test_a_role_change_away_from_store_manager_releases_the_branch(): void
    {
        $admin = $this->createAdmin();
        [$toCustomer, , $first] = $this->createStoreManagerWithStore('to-customer@example.com', 'First Branch');
        [$toAdmin, , $second] = $this->createStoreManagerWithStore('to-admin@example.com', 'Second Branch');
        [$stays, , $third] = $this->createStoreManagerWithStore('stays@example.com', 'Third Branch');
        $this->signInPortal($admin);

        $this->putJson("/api/admin/users/{$toCustomer->id}", ['role' => 'customers'])->assertOk()->assertJsonPath('data.user.store', null);
        $this->putJson("/api/admin/users/{$toAdmin->id}", ['role' => 'admin'])->assertOk()->assertJsonPath('data.user.store', null);

        $this->assertAssignments(
            [$toCustomer->id => null, $toAdmin->id => null, $stays->id => $third->id],
            [$first->id => null, $second->id => null, $third->id => $stays->id],
        );
    }

    /** #335: a customer or a stores manager switched to store manager keeps the branch chosen in the same save. */
    public function test_a_role_switch_to_store_manager_keeps_the_branch_chosen_in_the_same_save(): void
    {
        $admin = $this->createAdmin();
        [$customer] = $this->createCustomer();
        $otherAdmin = $this->createAdmin('second-admin@example.com');
        $first = Store::query()->create(['name' => 'First Branch', 'status' => 'active']);
        $second = Store::query()->create(['name' => 'Second Branch', 'status' => 'active']);
        $this->signInPortal($admin);

        $this->putJson("/api/admin/users/{$customer->id}", ['role' => 'store-manager', 'store_id' => $first->id])
            ->assertOk()->assertJsonPath('data.user.store.id', $first->id);
        $this->putJson("/api/admin/users/{$otherAdmin->id}", ['role' => 'store-manager', 'store_id' => $second->id])
            ->assertOk()->assertJsonPath('data.user.store.id', $second->id);
        // The online manager made a store manager runs the branch and leaves the Online store free.
        $third = Store::query()->create(['name' => 'Third Branch', 'status' => 'active']);
        $online = $this->createUserThroughApi('online@example.com', 'online-manager');
        $this->putJson("/api/admin/users/{$online['id']}", ['role' => 'store-manager', 'store_id' => $third->id])
            ->assertOk()->assertJsonPath('data.user.store.id', $third->id);

        $this->assertAssignments(
            [$customer->id => $first->id, $otherAdmin->id => $second->id, $online['id'] => $third->id],
            [$first->id => $customer->id, $second->id => $otherAdmin->id, $third->id => $online['id']],
        );
        $this->assertNull(Store::query()->where('system_key', 'online-store')->value('store_manager_id'));
    }

    /**
     * #335: `store_id` names a physical branch only. The Online store and the central warehouse are refused on
     * create and edit, with no account left behind and every link as it was.
     */
    public function test_store_id_accepts_only_a_physical_branch_and_a_refusal_changes_nothing(): void
    {
        $admin = $this->createAdmin();
        [$manager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Kept Branch');
        $this->signInPortal($admin);
        $online = $this->createUserThroughApi('online@example.com', 'online-manager');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $users = User::query()->count();
        $managers = StoreManager::query()->count();

        foreach (['online-store', 'central-warehouse', 'missing'] as $key) {
            $storeId = $key === 'missing' ? 999999 : Store::query()->where('system_key', $key)->firstOrFail()->id;

            $this->postJson('/api/admin/users', [
                'first_name' => 'Cross',
                'last_name' => 'Bound',
                'email' => "cross-{$key}@example.com",
                'password' => 'password123',
                'password_confirmation' => 'password123',
                'role' => 'store-manager',
                'status' => 'active',
                'store_id' => $storeId,
            ])->assertUnprocessable()->assertJsonValidationErrors(['store_id']);
            $this->putJson("/api/admin/users/{$manager->id}", ['role' => 'store-manager', 'store_id' => $storeId])
                ->assertUnprocessable()->assertJsonValidationErrors(['store_id']);

            $this->assertSame($users, User::query()->count(), $key);
            $this->assertSame($managers, StoreManager::query()->count(), $key);
            $this->assertAssignments([$manager->id => $branch->id, $online['id'] => $onlineStore->id], [$branch->id => $manager->id]);
        }
    }

    /**
     * #334: the card's power button disables and re-enables a branch, and sending the same
     * status again is harmless. Each write changes only the branch's status: the list and
     * the details keep its name, manager, contact data, description and address, the
     * manager's own account keeps its status, and the other branch is untouched.
     */
    public function test_store_status_route_disables_enables_and_repeats_without_touching_anything_else(): void
    {
        $admin = $this->createAdmin();
        [$managerUser, $storeManager, $store] = $this->createStoreManagerWithStore('branch@example.com', 'Toggled Branch');
        [, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        // A disabled manager account: a store write that mirrored its status onto the
        // manager in either direction would show up here.
        $managerUser->forceFill(['status' => 'disabled'])->save();
        $this->signInPortal($admin);

        $statusFree = fn (array $store): array => array_diff_key($store, array_flip(['status', 'status_label', 'updated_at']));
        $reads = function () use ($store, $other, $managerUser): array {
            $listed = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->keyBy('id');

            return [
                'detail' => $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store'),
                'listed' => $listed->get($store->id),
                'other' => $this->getJson('/api/admin/stores/'.$other->id)->assertOk()->json('data.store'),
                'otherListed' => $listed->get($other->id),
                'manager' => $this->getJson('/api/admin/users/'.$managerUser->id)->assertOk()->json('data.user'),
            ];
        };
        $before = $reads();
        $this->assertSame('active', $before['detail']['status']);
        $this->assertSame($storeManager->id, $before['detail']['manager']['store_manager_id']);
        $this->assertSame('Flagship handcrafted branch', $before['detail']['description']);

        foreach (['disabled', 'disabled', 'active', 'active'] as $status) {
            $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => $status])->assertOk()
                ->assertJsonPath('data.store.id', $store->id)
                ->assertJsonPath('data.store.status', $status);

            $after = $reads();
            foreach (['detail', 'listed'] as $read) {
                $this->assertSame($status, $after[$read]['status'], "{$read} after {$status}");
                $this->assertSame($statusFree($before[$read]), $statusFree($after[$read]), "{$read} after {$status}");
            }
            $this->assertSame($before['other'], $after['other'], "other branch after {$status}");
            $this->assertSame($before['otherListed'], $after['otherListed'], "other branch in the list after {$status}");
            $this->assertSame('disabled', $after['manager']['status'], "manager account after {$status}");
            $this->assertSame($before['manager'], $after['manager'], "manager account after {$status}");
        }
    }

    /**
     * #334: a status change for a store that does not exist answers 404 and changes nothing.
     */
    public function test_store_status_route_answers_404_for_a_missing_store_and_changes_nothing(): void
    {
        $admin = $this->createAdmin();
        [, , $store] = $this->createStoreManagerWithStore('branch@example.com', 'Kept Branch');
        $this->signInPortal($admin);
        $before = $this->getJson('/api/admin/stores')->assertOk()->json('data.stores');

        $this->postJson('/api/admin/stores/'.(Store::query()->max('id') + 100).'/status', ['status' => 'disabled'])
            ->assertNotFound()
            ->assertExactJson(['message' => 'Store not found.']);

        $this->assertSame($before, $this->getJson('/api/admin/stores')->assertOk()->json('data.stores'));
        $this->assertSame('active', $store->fresh()->status);
    }
}

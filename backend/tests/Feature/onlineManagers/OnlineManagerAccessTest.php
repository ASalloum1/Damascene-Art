<?php

namespace Tests\Feature\onlineManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\ReadsManagerAssignments;
use Tests\TestCase;

class OnlineManagerAccessTest extends TestCase
{
    use CreatesPortalFixtures;
    use ReadsManagerAssignments;
    use RefreshDatabase;

    public function test_admin_can_create_and_sign_in_an_online_manager_for_the_online_store(): void
    {
        $admin = $this->createAdmin();
        $this->signInPortal($admin)->postJson('/api/admin/users', [
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'online-manager',
            'status' => 'active',
        ])
            ->assertCreated()
            ->assertJsonPath('data.user.role', 'online-manager')
            ->assertJsonPath('data.user.store.name', 'المتجر الإلكتروني');

        $onlineManager = User::query()->where('email', 'online@example.com')->firstOrFail();
        $managerProfile = StoreManager::query()->where('user_id', $onlineManager->id)->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $this->assertSame($managerProfile->id, $onlineStore->store_manager_id);

        $this->signInPortal($onlineManager)
            ->getJson('/api/online-manager/profile')
            ->assertOk()
            ->assertJsonPath('data.profile.role', 'online-manager')
            ->assertJsonPath('data.profile.store.id', $onlineStore->id);

        $this->getJson('/api/store-manager/profile')
            ->assertForbidden();

        $this->putJson('/api/online-manager/profile', ['first_name' => 'Updated'])
            ->assertOk()->assertJsonPath('data.profile.first_name', 'Updated');
        $this->putJson('/api/online-manager/profile/password', [
            'current_password' => 'wrong', 'password' => 'newpassword123', 'password_confirmation' => 'newpassword123',
        ])->assertUnprocessable();
        $this->putJson('/api/online-manager/profile/password', [
            'current_password' => 'password123', 'password' => 'newpassword123', 'password_confirmation' => 'newpassword123',
        ])->assertOk();
        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_id' => $onlineManager->id]);
    }

    public function test_online_manager_role_without_an_online_store_assignment_cannot_sign_in(): void
    {
        $user = User::query()->create([
            'first_name' => 'Unassigned',
            'last_name' => 'Online Manager',
            'email' => 'unassigned-online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);

        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/staff/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie('damascene_staff_session', $bootstrap->getCookie('damascene_staff_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-STAFF', false)->getValue());

        $this->postJson('/api/staff/login', [
            'email' => 'unassigned-online@example.com',
            'password' => 'password123',
        ])
            ->assertForbidden()
            ->assertJsonPath('message', 'This actor account is not configured correctly.');
    }

    public function test_physical_store_manager_cannot_access_online_manager_routes(): void
    {
        [$manager] = $this->createStoreManagerWithStore();

        $this->signInPortal($manager)
            ->getJson('/api/online-manager/profile')
            ->assertForbidden()
            ->assertJsonPath('message', 'This action is not allowed for your account type.');
    }

    /**
     * #335 (Q2): a second online manager is refused on `role`, by create or by a role change. The first keeps the
     * Online store, and no account, manager record or edited field is left behind.
     */
    public function test_a_second_online_manager_is_refused_on_role_and_leaves_nothing_behind(): void
    {
        $admin = $this->createAdmin();
        [$customer] = $this->createCustomer();
        $this->signInPortal($admin);
        $first = $this->createUserThroughApi('first-online@example.com', 'online-manager');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $users = User::query()->count();
        $managers = StoreManager::query()->count();

        $this->postJson('/api/admin/users', [
            'first_name' => 'Second',
            'last_name' => 'Online',
            'email' => 'second-online@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'online-manager',
            'status' => 'active',
        ])->assertUnprocessable()
            ->assertJsonPath('errors.role.0', 'An online manager is already assigned.');
        $this->assertDatabaseMissing('users', ['email' => 'second-online@example.com']);

        $before = $this->getJson("/api/admin/users/{$customer->id}")->assertOk()->json('data.user');
        $this->putJson("/api/admin/users/{$customer->id}", ['first_name' => 'Changed', 'role' => 'online-manager'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.role.0', 'An online manager is already assigned.');

        $this->assertSame($users, User::query()->count());
        $this->assertSame($managers, StoreManager::query()->count());
        $this->assertSame($before, $this->getJson("/api/admin/users/{$customer->id}")->assertOk()->json('data.user'));
        $this->assertAssignments([$first['id'] => $onlineStore->id, $customer->id => null], []);
        $this->assertSame($first['store_manager_id'], $onlineStore->fresh()->store_manager_id);
    }

    /**
     * #335: no cross-binding either way, even by a direct request. A branch manager cannot take the Online store,
     * a store manager who still runs a branch cannot become the online manager (Q4), the online manager cannot run
     * a branch from either form, and a branch manager's own session cannot reassign anything.
     */
    public function test_branch_and_online_assignments_never_cross_and_a_refusal_changes_nothing(): void
    {
        $admin = $this->createAdmin();
        [$branchManager, $branchRecord, $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Kept Branch');
        $this->signInPortal($admin);
        $online = $this->createUserThroughApi('online@example.com', 'online-manager');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $unchanged = fn () => $this->assertAssignments(
            [$branchManager->id => $branch->id, $online['id'] => $onlineStore->id],
            [$branch->id => $branchManager->id],
        );

        $this->putJson("/api/admin/users/{$branchManager->id}", ['store_id' => $onlineStore->id])
            ->assertUnprocessable()->assertJsonValidationErrors(['store_id']);
        $unchanged();

        $this->putJson("/api/admin/users/{$branchManager->id}", ['role' => 'online-manager'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['role' => "Clear this manager's branch before making them the online manager."]);
        $this->getJson("/api/admin/users/{$branchManager->id}")->assertOk()->assertJsonPath('data.user.role', 'store-manager');
        $unchanged();

        $this->putJson("/api/admin/stores/{$branch->id}", ['manager_id' => $online['store_manager_id']])
            ->assertUnprocessable()->assertJsonValidationErrors(['manager_id']);
        $unchanged();

        // `store_id` belongs to a store manager only, so the online manager's edit ignores it.
        $this->putJson("/api/admin/users/{$online['id']}", ['role' => 'online-manager', 'store_id' => $branch->id])
            ->assertOk()->assertJsonPath('data.user.store.id', $onlineStore->id);
        $unchanged();

        [$intruder] = $this->createStoreManagerWithStore('intruder@example.com', 'Intruder Branch');
        $this->signInPortal($intruder);
        $this->putJson("/api/admin/stores/{$branch->id}", ['manager_id' => $branchRecord->id])->assertForbidden();
        $this->putJson("/api/admin/users/{$online['id']}", ['role' => 'store-manager', 'store_id' => $branch->id])->assertForbidden();
        $this->signInPortal($admin);
        $unchanged();
    }
}

<?php

namespace Tests\Feature\onlineManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class OnlineManagerAccessTest extends TestCase
{
    use CreatesPortalFixtures;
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
}

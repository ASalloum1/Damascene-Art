<?php

namespace Tests\Feature\onlineManagers;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class OnlineManagerAccessTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_can_create_and_sign_in_an_online_manager_for_the_online_store(): void
    {
        $admin = $this->createAdmin();
        $adminToken = $admin->createToken('admin-api-token')->plainTextToken;

        $this->withToken($adminToken)->postJson('/api/admin/users', [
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

        $login = $this->postJson('/api/login', [
            'email' => 'online@example.com',
            'password' => 'password123',
        ])
            ->assertOk()
            ->assertJsonPath('data.user.type', 'online-manager');

        $token = $login->json('data.token');

        Auth::forgetGuards();

        $this->withToken($token)
            ->getJson('/api/online-manager/profile')
            ->assertOk()
            ->assertJsonPath('data.profile.role', 'online-manager')
            ->assertJsonPath('data.profile.store.id', $onlineStore->id);

        $this->withToken($token)
            ->getJson('/api/store-manager/profile')
            ->assertForbidden();

        $this->withToken($token)->putJson('/api/online-manager/profile', ['first_name' => 'Updated'])
            ->assertOk()->assertJsonPath('data.profile.first_name', 'Updated');
        $this->withToken($token)->putJson('/api/online-manager/profile/password', [
            'current_password' => 'wrong', 'password' => 'newpassword123', 'password_confirmation' => 'newpassword123',
        ])->assertUnprocessable();
        $this->withToken($token)->putJson('/api/online-manager/profile/password', [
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

        $this->postJson('/api/login', [
            'email' => 'unassigned-online@example.com',
            'password' => 'password123',
        ])
            ->assertForbidden()
            ->assertJsonPath('message', 'This actor account is not configured correctly.');
    }

    public function test_physical_store_manager_cannot_access_online_manager_routes(): void
    {
        [$manager] = $this->createStoreManagerWithStore();

        $this->authenticateWithToken($manager)
            ->getJson('/api/online-manager/profile')
            ->assertForbidden()
            ->assertJsonPath('message', 'This action is not allowed for your account type.');
    }
}

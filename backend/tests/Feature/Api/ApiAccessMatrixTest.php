<?php

namespace Tests\Feature\Api;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ApiAccessMatrixTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_api_access_matrix_matches_public_and_actor_protected_routes(): void
    {
        $adminUser = $this->createAdmin();
        [$customerUser] = $this->createCustomer();
        [$storeManagerUser, , $store] = $this->createStoreManagerWithStore();
        $this->createProduct($store);
        $onlineManagerUser = $this->createOnlineManager();

        $this->getJson('/api/customers/categories')->assertOk();
        $this->getJson('/api/customers/products')->assertOk();
        $this->getJson('/api/customers/search?q=Mosaic')->assertOk();

        $this->getJson('/api/customers/account')->assertStatus(401);
        $this->getJson('/api/admin/dashboard')->assertStatus(401);
        $this->getJson('/api/store-manager/dashboard')->assertStatus(401);
        $this->getJson('/api/online-manager/dashboard')->assertStatus(401);

        Sanctum::actingAs($customerUser);

        $this->getJson('/api/customers/profile')->assertOk();
        $this->getJson('/api/admin/dashboard')
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);
        $this->getJson('/api/online-manager/dashboard')->assertStatus(403);

        Sanctum::actingAs($adminUser);

        $this->getJson('/api/admin/dashboard')->assertOk();
        $this->getJson('/api/store-manager/dashboard')
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);
        $this->getJson('/api/online-manager/dashboard')->assertStatus(403);

        Sanctum::actingAs($storeManagerUser);

        $this->getJson('/api/store-manager/dashboard')->assertOk();
        $this->getJson('/api/online-manager/dashboard')->assertStatus(403);
        $this->getJson('/api/customers/account')
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);

        Sanctum::actingAs($onlineManagerUser);
        $this->getJson('/api/online-manager/dashboard')->assertOk();
        $this->getJson('/api/store-manager/dashboard')->assertStatus(403);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-dashboard@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

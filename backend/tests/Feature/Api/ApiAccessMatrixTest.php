<?php

namespace Tests\Feature\Api;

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

        $this->getJson('/api/customers/categories')->assertOk();
        $this->getJson('/api/customers/products')->assertOk();
        $this->getJson('/api/customers/search?q=Mosaic')->assertOk();

        $this->getJson('/api/customers/account')->assertStatus(401);
        $this->getJson('/api/admin/dashboard')->assertStatus(401);
        $this->getJson('/api/store-manager/dashboard')->assertStatus(401);

        Sanctum::actingAs($customerUser);

        $this->getJson('/api/customers/profile')->assertOk();
        $this->getJson('/api/admin/dashboard')
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);

        Sanctum::actingAs($adminUser);

        $this->getJson('/api/admin/dashboard')->assertOk();
        $this->getJson('/api/store-manager/dashboard')
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);

        Sanctum::actingAs($storeManagerUser);

        $this->getJson('/api/store-manager/dashboard')->assertOk();
        $this->getJson('/api/customers/account')
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);
    }
}

<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * POST /api/admin/stores takes manager_id = store_managers.id, which differs
 * from users.id. The admin user and store lists expose it so the panel can
 * send the right value.
 */
class AdminStoreManagerIdTest extends TestCase
{
    use RefreshDatabase;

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

        Sanctum::actingAs($adminUser);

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
}

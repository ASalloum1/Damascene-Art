<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CreateStoreManagerTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_create_a_store_manager(): void
    {
        $adminUser = User::create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'admin@example.com',
            'password' => bcrypt('password123'),
            'address' => 'Damascus',
            'type' => 'admin',
        ]);

        Admin::create([
            'user_id' => $adminUser->id,
        ]);

        $this->authenticateWithToken($adminUser);

        $response = $this->postJson('/api/admin/store-managers', [
            'name' => 'Store Boss',
            'phone' => '0999999999',
            'email' => 'manager@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'address' => 'Damascus',
            'status' => 'active',
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Store manager created successfully.',
            ]);

        $this->assertDatabaseHas('users', [
            'first_name' => 'Store',
            'last_name' => 'Boss',
            'phone' => '0999999999',
            'email' => 'manager@example.com',
            'address' => 'Damascus',
            'type' => 'store-manager',
        ]);

        $this->assertDatabaseHas('store_managers', [
            'status' => 'active',
        ]);
    }

    public function test_admin_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/admin/store-managers', [
            'name' => 'Store Boss',
            'phone' => '0999999999',
            'email' => 'manager@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'address' => 'Damascus',
            'status' => 'active',
        ]);

        $response->assertStatus(401);
    }

    public function test_non_admin_user_cannot_access_admin_route(): void
    {
        $user = User::create([
            'first_name' => 'Customer',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'customer@example.com',
            'password' => bcrypt('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $this->authenticateWithToken($user);

        $response = $this->postJson('/api/admin/store-managers', [
            'name' => 'Store Boss',
            'phone' => '0999999999',
            'email' => 'manager@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'address' => 'Damascus',
            'status' => 'active',
        ]);

        $response
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);
    }

    public function test_store_manager_creation_returns_validation_errors(): void
    {
        $adminUser = User::create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'admin@example.com',
            'password' => bcrypt('password123'),
            'address' => 'Damascus',
            'type' => 'admin',
        ]);

        Admin::create([
            'user_id' => $adminUser->id,
        ]);

        $this->authenticateWithToken($adminUser);

        $response = $this->postJson('/api/admin/store-managers', [
            'name' => '',
            'phone' => '',
            'email' => 'invalid-email',
            'password' => 'short',
            'password_confirmation' => 'different',
            'address' => '',
            'status' => '',
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonStructure([
                'message',
                'errors' => ['first_name', 'last_name', 'phone', 'email', 'password', 'address', 'status'],
            ]);
    }
}

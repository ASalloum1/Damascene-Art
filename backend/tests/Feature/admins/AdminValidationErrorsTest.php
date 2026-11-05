<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Invalid input on admin endpoints must come back as 422 with an errors
 * object, not as the generic 500 of PortalController::respond().
 */
class AdminValidationErrorsTest extends TestCase
{
    use RefreshDatabase;

    public function test_create_user_with_taken_email_returns_422(): void
    {
        $adminUser = $this->createAdmin();

        Sanctum::actingAs($adminUser);

        $this->postJson('/api/admin/users', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'email' => 'admin@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'customer',
            'status' => 'active',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['email']);
    }

    public function test_create_store_without_manager_id_returns_422(): void
    {
        $adminUser = $this->createAdmin();

        Sanctum::actingAs($adminUser);

        $this->postJson('/api/admin/stores', [
            'name' => 'Damascus Crafts',
            'status' => 'active',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['manager_id']);
    }

    private function createAdmin(): User
    {
        $adminUser = User::query()->create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'phone' => '0999000001',
            'email' => 'admin@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'admin',
            'status' => 'active',
        ]);

        Admin::query()->create([
            'user_id' => $adminUser->id,
        ]);

        return $adminUser;
    }
}

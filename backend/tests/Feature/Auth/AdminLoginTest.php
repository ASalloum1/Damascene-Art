<?php

namespace Tests\Feature\Auth;

use App\Models\Admin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AdminLoginTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_log_in_and_receive_a_token(): void
    {
        $user = User::create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'admin@example.com',
            'password' => Hash::make('password123'),
            'address' => 'Damascus',
            'type' => 'admin',
        ]);

        Admin::create([
            'user_id' => $user->id,
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'password123',
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Logged in successfully.',
                'token_type' => 'Bearer',
                'type' => 'admin',
            ])
            ->assertJsonStructure([
                'message',
                'data' => ['token', 'token_type', 'user'],
            ]);

        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_user_without_actor_record_cannot_log_in(): void
    {
        User::create([
            'first_name' => 'Normal',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'user@example.com',
            'password' => Hash::make('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'user@example.com',
            'password' => 'password123',
        ]);

        $response
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This actor account is not configured correctly.',
            ]);
    }
}

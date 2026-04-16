<?php

namespace Tests\Feature\Auth;

use App\Models\Customer;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class ActorLoginTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_log_in_and_receive_a_token(): void
    {
        $user = User::create([
            'first_name' => 'Customer',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'customer@example.com',
            'password' => Hash::make('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        Customer::create([
            'user_id' => $user->id,
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'customer@example.com',
            'password' => 'password123',
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Logged in successfully.',
                'token_type' => 'Bearer',
                'type' => 'customers',
            ])
            ->assertJsonStructure([
                'message',
                'data' => ['token', 'token_type', 'user'],
            ]);
    }

    public function test_store_manager_can_log_in_and_receive_a_token(): void
    {
        $user = User::create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999999999',
            'email' => 'manager@example.com',
            'password' => Hash::make('password123'),
            'address' => 'Damascus',
            'type' => 'store-manager',
        ]);

        StoreManager::create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'manager@example.com',
            'password' => 'password123',
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Logged in successfully.',
                'token_type' => 'Bearer',
                'type' => 'store-manager',
            ])
            ->assertJsonStructure([
                'message',
                'data' => ['token', 'token_type', 'user'],
            ]);
    }

    public function test_invalid_credentials_are_rejected(): void
    {
        $user = User::create([
            'first_name' => 'Customer',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'customer@example.com',
            'password' => Hash::make('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        Customer::create([
            'user_id' => $user->id,
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'customer@example.com',
            'password' => 'wrong-password',
        ]);

        $response
            ->assertStatus(401)
            ->assertJson([
                'message' => 'Invalid credentials.',
            ]);
    }
}

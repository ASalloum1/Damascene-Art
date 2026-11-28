<?php

namespace Tests\Feature\Auth;

use App\Models\Customer;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ActorLoginTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_logging_in_preserves_existing_device_tokens(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $deviceToken = $user->createToken('paired scanner', ['pos:scan']);

        $this->postJson('/api/login', [
            'email' => $user->email,
            'password' => 'password123',
        ])->assertOk();

        $this->assertDatabaseHas('personal_access_tokens', ['id' => $deviceToken->accessToken->id]);
        $this->withToken($deviceToken->plainTextToken)
            ->getJson('/api/customers/account')
            ->assertForbidden();
        $this->withToken($deviceToken->plainTextToken)
            ->getJson('/api/scene/themes')
            ->assertForbidden();
    }

    public function test_scanner_tokens_cannot_use_role_compatible_staff_routes(): void
    {
        $admin = $this->createAdmin();
        [$manager] = $this->createStoreManagerWithStore();
        $this->withToken($admin->createToken('scanner', ['pos:scan'])->plainTextToken)
            ->getJson('/api/admin/dashboard')->assertForbidden();
        auth()->forgetGuards();
        $this->withToken($manager->createToken('scanner', ['pos:scan'])->plainTextToken)
            ->getJson('/api/store-manager/dashboard')->assertForbidden();
    }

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

<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\TestCase;

class InsertDatabaseRowTest extends TestCase
{
    use BootsApplicationInEnvironment;
    use RefreshDatabase;

    protected function applicationEnvironment(): string
    {
        return 'local';
    }

    public function test_admin_can_insert_row_into_allowed_table(): void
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

        $customerUser = User::create([
            'first_name' => 'Customer',
            'last_name' => 'User',
            'phone' => '0999000000',
            'email' => 'customer@example.com',
            'password' => bcrypt('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $customer = Customer::create([
            'user_id' => $customerUser->id,
        ]);

        $this->authenticateWithToken($adminUser);

        $response = $this->postJson('/api/admin/insert', [
            'table_name' => 'addresses',
            'data' => [
                'customer_id' => $customer->id,
                'country' => 'Syria',
                'street' => 'Al Hamra Street',
                'city' => 'Damascus',
                'zip_code' => '12345',
            ],
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Row inserted successfully.',
            ])
            ->assertJsonFragment([
                'table_name' => 'addresses',
                'customer_id' => $customer->id,
                'country' => 'Syria',
                'street' => 'Al Hamra Street',
            ]);

        $this->assertDatabaseHas('addresses', [
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => '12345',
        ]);
    }

    public function test_insert_database_row_route_requires_authentication(): void
    {
        $customerUser = User::create([
            'first_name' => 'Public',
            'last_name' => 'Customer',
            'phone' => '0999000001',
            'email' => 'public-customer@example.com',
            'password' => bcrypt('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $customer = Customer::create([
            'user_id' => $customerUser->id,
        ]);

        $response = $this->postJson('/api/admin/insert', [
            'table_name' => 'addresses',
            'data' => [
                'customer_id' => $customer->id,
                'country' => 'Syria',
                'street' => 'Public Street',
                'city' => 'Damascus',
                'zip_code' => '12345',
            ],
        ]);

        $response
            ->assertUnauthorized()
            ->assertJson([
                'message' => 'Unauthenticated.',
            ]);

        $this->assertDatabaseMissing('addresses', [
            'street' => 'Public Street',
        ]);
    }

    public function test_non_admin_user_cannot_insert_database_row(): void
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

        $customerUser = User::create([
            'first_name' => 'Token',
            'last_name' => 'Customer',
            'phone' => '0999000002',
            'email' => 'token-customer@example.com',
            'password' => bcrypt('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $customer = Customer::create([
            'user_id' => $customerUser->id,
        ]);

        $response = $this->postJson('/api/admin/insert', [
            'table_name' => 'addresses',
            'data' => [
                'customer_id' => $customer->id,
                'country' => 'Syria',
                'street' => 'Token Street',
                'city' => 'Damascus',
                'zip_code' => '54321',
            ],
        ]);

        $response
            ->assertForbidden()
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);

        $this->assertDatabaseMissing('addresses', [
            'street' => 'Token Street',
        ]);
    }

    public function test_insert_database_row_returns_validation_errors_for_disallowed_table(): void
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

        $response = $this->postJson('/api/admin/insert', [
            'table_name' => 'migrations',
            'data' => [
                'migration' => 'custom',
            ],
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['table_name']);
    }

    public function test_insert_database_row_returns_validation_errors_for_unknown_columns(): void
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

        $response = $this->postJson('/api/admin/insert', [
            'table_name' => 'addresses',
            'data' => [
                'customer_id' => 1,
                'country_code' => 'SY',
            ],
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['data.country_code']);
    }

    public function test_insert_into_users_table_is_blocked(): void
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

        $response = $this->postJson('/api/admin/insert', [
            'table_name' => 'users',
            'data' => [
                'first_name' => 'Raw',
                'last_name' => 'Insert',
                'phone' => '0999111111',
                'email' => 'raw-admin@example.com',
                'password' => 'password123',
                'address' => 'Damascus',
                'type' => 'admin',
            ],
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors([
                'table_name' => 'The selected table is not allowed for admin inserts.',
            ]);

        $this->assertDatabaseMissing('users', [
            'email' => 'raw-admin@example.com',
        ]);
    }

    public function test_insert_into_admins_table_is_blocked(): void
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

        $customerUser = User::create([
            'first_name' => 'Customer',
            'last_name' => 'User',
            'phone' => '0999000000',
            'email' => 'customer@example.com',
            'password' => bcrypt('password123'),
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $this->authenticateWithToken($adminUser);

        $response = $this->postJson('/api/admin/insert', [
            'table_name' => 'admins',
            'data' => [
                'user_id' => $customerUser->id,
            ],
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors([
                'table_name' => 'The selected table is not allowed for admin inserts.',
            ]);

        $this->assertDatabaseMissing('admins', [
            'user_id' => $customerUser->id,
        ]);
    }
}

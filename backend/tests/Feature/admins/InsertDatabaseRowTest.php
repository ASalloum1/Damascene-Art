<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InsertDatabaseRowTest extends TestCase
{
    use RefreshDatabase;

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

        Sanctum::actingAs($adminUser);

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

    public function test_insert_database_row_route_is_accessible_without_authentication(): void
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
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Row inserted successfully.',
                'table_name' => 'addresses',
                'country' => 'Syria',
                'street' => 'Public Street',
            ]);
    }

    public function test_non_admin_user_can_insert_database_row_when_route_is_public(): void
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

        Sanctum::actingAs($user);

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
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Row inserted successfully.',
                'table_name' => 'addresses',
                'country' => 'Syria',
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

        Sanctum::actingAs($adminUser);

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

        Sanctum::actingAs($adminUser);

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
}

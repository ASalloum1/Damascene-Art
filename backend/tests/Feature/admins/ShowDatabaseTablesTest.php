<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\TestCase;

class ShowDatabaseTablesTest extends TestCase
{
    use BootsApplicationInEnvironment;
    use RefreshDatabase;

    protected function applicationEnvironment(): string
    {
        return 'local';
    }

    public function test_admin_can_retrieve_all_table_names_and_content(): void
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

        $admin = Admin::create([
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

        $response = $this->getJson('/api/admin/tables');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Database tables retrieved successfully.',
            ])
            ->assertJsonStructure([
                'message',
                'data' => [
                    'table_names',
                    'tables',
                ],
            ]);

        $this->assertContains('users', $response->json('data.table_names'));
        $this->assertContains('admins', $response->json('data.table_names'));
        $this->assertContains('customers', $response->json('data.table_names'));

        $users = collect($response->json('data.tables.users'));
        $admins = collect($response->json('data.tables.admins'));
        $customers = collect($response->json('data.tables.customers'));

        $this->assertTrue($users->contains(fn (array $row): bool => (int) $row['id'] === $adminUser->id && $row['email'] === 'admin@example.com'));
        $this->assertTrue($users->contains(fn (array $row): bool => (int) $row['id'] === $customerUser->id && $row['email'] === 'customer@example.com'));
        $this->assertTrue($admins->contains(fn (array $row): bool => (int) $row['id'] === $admin->id && (int) $row['user_id'] === $adminUser->id));
        $this->assertTrue($customers->contains(fn (array $row): bool => (int) $row['id'] === $customer->id && (int) $row['user_id'] === $customerUser->id));
        $this->assertIsArray($response->json('data.tables.addresses'));
    }

    public function test_tables_route_requires_authentication(): void
    {
        $response = $this->getJson('/api/admin/tables');

        $response
            ->assertUnauthorized()
            ->assertJson([
                'message' => 'Unauthenticated.',
            ])
            ->assertJsonMissingPath('data');
    }

    public function test_non_admin_user_cannot_retrieve_tables(): void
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

        $response = $this->getJson('/api/admin/tables');

        $response
            ->assertForbidden()
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ])
            ->assertJsonMissingPath('data');
    }
}

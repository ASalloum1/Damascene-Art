<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\TestCase;

class CreateDatabaseTableTest extends TestCase
{
    use BootsApplicationInEnvironment;
    use RefreshDatabase;

    protected function applicationEnvironment(): string
    {
        return 'local';
    }

    public function test_admin_can_create_a_new_database_table(): void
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

        $response = $this->postJson('/api/admin/tables', [
            'table_name' => 'custom_reports',
            'columns' => [
                [
                    'name' => 'title',
                    'type' => 'string',
                ],
                [
                    'name' => 'notes',
                    'type' => 'text',
                    'nullable' => true,
                ],
                [
                    'name' => 'amount',
                    'type' => 'decimal',
                    'precision' => 10,
                    'scale' => 2,
                ],
                [
                    'name' => 'is_active',
                    'type' => 'boolean',
                ],
            ],
            'timestamps' => true,
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Table created successfully.',
            ])
            ->assertJsonFragment([
                'table_name' => 'custom_reports',
            ]);

        $this->assertTrue(Schema::hasTable('custom_reports'));
        $this->assertTrue(Schema::hasColumns('custom_reports', [
            'id',
            'title',
            'notes',
            'amount',
            'is_active',
            'created_at',
            'updated_at',
        ]));
    }

    public function test_create_database_table_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/admin/tables', [
            'table_name' => 'custom_reports',
            'columns' => [
                ['name' => 'title', 'type' => 'string'],
            ],
        ]);

        $response
            ->assertUnauthorized()
            ->assertJson([
                'message' => 'Unauthenticated.',
            ]);

        $this->assertFalse(Schema::hasTable('custom_reports'));
    }

    public function test_non_admin_user_cannot_create_a_database_table(): void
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

        $response = $this->postJson('/api/admin/tables', [
            'table_name' => 'custom_reports',
            'columns' => [
                ['name' => 'title', 'type' => 'string'],
            ],
        ]);

        $response
            ->assertForbidden()
            ->assertJson([
                'message' => 'This action is not allowed for your account type.',
            ]);

        $this->assertFalse(Schema::hasTable('custom_reports'));
    }

    public function test_create_database_table_returns_validation_errors(): void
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

        $response = $this->postJson('/api/admin/tables', [
            'table_name' => 'users',
            'columns' => [
                ['name' => 'id', 'type' => 'string'],
                ['name' => 'id', 'type' => 'integer'],
            ],
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonStructure([
                'message',
                'errors' => ['table_name', 'columns'],
            ]);
    }
}

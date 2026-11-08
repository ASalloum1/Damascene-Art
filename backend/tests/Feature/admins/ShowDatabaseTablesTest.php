<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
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

    public function test_tables_response_never_includes_password_or_token_columns(): void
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

        $adminUser->forceFill(['remember_token' => 'remember-me-secret'])->save();
        $adminUser->createToken('inspector-test');

        DB::table('password_reset_tokens')->insert([
            'email' => 'admin@example.com',
            'token' => 'reset-token-secret',
            'created_at' => now(),
        ]);

        $secrets = [
            $adminUser->getAuthPassword(),
            'remember-me-secret',
            DB::table('personal_access_tokens')->value('token'),
            'reset-token-secret',
        ];

        Sanctum::actingAs($adminUser);

        $response = $this->getJson('/api/admin/tables');

        $response->assertOk();

        $users = $response->json('data.tables.users');
        $accessTokens = $response->json('data.tables.personal_access_tokens');
        $resetTokens = $response->json('data.tables.password_reset_tokens');

        $this->assertSame('admin@example.com', $users[0]['email']);
        $this->assertArrayNotHasKey('password', $users[0]);
        $this->assertArrayNotHasKey('remember_token', $users[0]);

        $this->assertSame('inspector-test', $accessTokens[0]['name']);
        $this->assertSame($adminUser->id, (int) $accessTokens[0]['tokenable_id']);
        $this->assertArrayNotHasKey('token', $accessTokens[0]);

        $this->assertSame('admin@example.com', $resetTokens[0]['email']);
        $this->assertArrayNotHasKey('token', $resetTokens[0]);

        $everyValue = collect($response->json('data.tables'))->flatten()->all();

        foreach ($secrets as $secret) {
            $this->assertNotContains($secret, $everyValue);
        }
    }
}

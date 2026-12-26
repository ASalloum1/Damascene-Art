<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\OneTimeLink;
use App\Models\Restoration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\BootsApplicationInEnvironment;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ShowDatabaseTablesTest extends TestCase
{
    use BootsApplicationInEnvironment;
    use CreatesPortalFixtures;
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

        $this->signInPortal($adminUser);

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

    /** Only the customer sees anything of their pictures (#414). */
    public function test_the_tables_show_and_take_nothing_of_a_customers_restorations(): void
    {
        [, $customer] = $this->createCustomer();
        Restoration::query()->create([
            'customer_id' => $customer->id, 'status' => 'queued', 'folder' => '5c1f3a52-0a1f-4a7e-9c56-3f6f2f3f6b11', 'width' => 400, 'height' => 300, 'queued_at' => now(),
        ]);
        DB::table('restoration_days')->insert(['customer_id' => $customer->id, 'day' => '2026-12-26', 'sent' => 1]);
        DB::table('restoration_line')->insert(['token' => '0b8f6c1e-7d53-4a51-9a0e-6a4f0c1d2e3f', 'started_at' => now()]);
        $this->signInPortal($this->createAdmin());

        $response = $this->getJson('/api/admin/tables')->assertOk();

        foreach (['restorations', 'restoration_days', 'restoration_line'] as $table) {
            $this->assertContains($table, $response->json('data.table_names'));
            $this->assertSame([], $response->json('data.tables.'.$table), $table);
            $this->postJson('/api/admin/insert', ['table_name' => $table, 'data' => ['customer_id' => $customer->id]])
                ->assertStatus(422)->assertJsonPath('errors.table_name.0', 'The selected table is not allowed for admin inserts.');
        }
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
        [$user] = $this->createStoreManagerWithStore();
        $this->signInPortal($user);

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

        OneTimeLink::issue($adminUser, OneTimeLink::ACTIVATION, 'admin@example.com');

        $secrets = [
            $adminUser->getAuthPassword(),
            'remember-me-secret',
            DB::table('personal_access_tokens')->value('token'),
            'reset-token-secret',
            DB::table('one_time_links')->value('token_hash'),
        ];

        $this->signInPortal($adminUser);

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

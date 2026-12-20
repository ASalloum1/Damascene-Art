<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminPortalTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_branch_created_without_visit_fields_gets_default_hours_and_no_location(): void
    {
        $admin = $this->createStaffUser('Lina', 'Haddad', 'admin@example.com', 'admin');
        Admin::query()->create(['user_id' => $admin->id]);
        $manager = $this->createStaffUser('Karim', 'Nassar', 'manager@example.com', 'store-manager');
        $profile = StoreManager::query()->create(['user_id' => $manager->id, 'status' => 'active']);
        $this->signInPortal($admin);

        $id = $this->postJson('/api/admin/stores', [
            'name' => 'Old Town', 'manager_id' => $profile->id, 'status' => 'active',
        ])->assertCreated()->assertJsonPath('data.store.visit.opens', '10:00')->json('data.store.id');

        $this->getJson('/api/admin/stores/'.$id)->assertOk()
            ->assertJsonPath('data.store.visit.opens', '10:00')
            ->assertJsonPath('data.store.visit.closes', '22:00')
            ->assertJsonPath('data.store.visit.off', [5]);
        $this->getJson('/api/admin/stores')->assertOk()
            ->assertJsonPath('data.stores.0.has_location', false);
    }

    public function test_admin_can_view_dashboard_and_create_users(): void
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

        $product = $this->createCatalog();
        [$customerUser, $customer] = $this->createCustomer();
        unset($customerUser);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-20260505-0001',
            'payment_method' => 'credit_card',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 110,
            'placed_at' => now(),
        ]);

        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 2,
            'sum_price' => 120,
            'product_id' => $product->id,
        ]);

        $this->signInPortal($adminUser);

        $dashboardResponse = $this->getJson('/api/admin/dashboard');

        $dashboardResponse
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Dashboard retrieved successfully.',
            ])
            ->assertJsonStructure([
                'message',
                'data' => [
                    'scope',
                    'as_of',
                    'business_date',
                    'tasks',
                    'metrics',
                    'sites',
                ],
            ])
            ->assertJsonPath('data.scope', 'admin');

        $createUserResponse = $this->postJson('/api/admin/users', [
            'first_name' => 'New',
            'last_name' => 'Customer',
            'email' => 'new-customer@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'phone' => '0999000005',
            'address' => 'Aleppo',
            'role' => 'customers',
            'status' => 'active',
        ]);

        $createUserResponse
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'User created successfully.',
                'role' => 'customers',
            ]);

        $this->assertDatabaseHas('users', [
            'email' => 'new-customer@example.com',
            'type' => 'customers',
            'status' => 'active',
        ]);
    }

    // #330: the users page reads the list once; each row and the details read carry the same data,
    // with the store on a branch manager and the Online store on the online manager.
    public function test_admin_lists_and_shows_users_with_their_store_and_no_account_secrets(): void
    {
        $admin = $this->createStaffUser('Lina', 'Haddad', 'lina.admin@example.com', 'admin');
        Admin::query()->create(['user_id' => $admin->id]);
        $branchManager = $this->createStaffUser('Karim', 'Nassar', 'karim.branch@example.com', 'store-manager', '0944000111');
        $profile = StoreManager::query()->create(['user_id' => $branchManager->id, 'status' => 'active']);
        $branch = Store::query()->create(['store_manager_id' => $profile->id, 'name' => 'Old Town Branch', 'status' => 'active']);
        $branchManager->forceFill(['last_active_at' => '2026-12-18 09:30:00'])->save();
        [$customer] = $this->createCustomer();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $this->signInPortal($admin);
        $onlineManagerId = $this->postJson('/api/admin/users', [
            'first_name' => 'Maya',
            'last_name' => 'Online',
            'email' => 'maya.online@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'online-manager',
            'status' => 'active',
        ])->assertCreated()->json('data.user.id');

        $list = $this->getJson('/api/admin/users')->assertOk();
        $users = collect($list->json('data.users'))->keyBy('email');
        $this->assertSame(
            ['maya.online@example.com', 'customer@example.com', 'karim.branch@example.com', 'lina.admin@example.com'],
            $users->keys()->all(),
            'The list is newest first and holds every account.',
        );

        $branchRow = $users['karim.branch@example.com'];
        $this->assertSame($branchManager->id, $branchRow['id']);
        $this->assertSame('Karim', $branchRow['first_name']);
        $this->assertSame('Nassar', $branchRow['last_name']);
        $this->assertSame('Karim Nassar', $branchRow['full_name']);
        $this->assertSame('0944000111', $branchRow['phone']);
        $this->assertSame('store-manager', $branchRow['role']);
        $this->assertSame('active', $branchRow['status']);
        $this->assertSame(['id' => $branch->id, 'name' => 'Old Town Branch'], $branchRow['store']);
        $this->assertNotNull($branchRow['registered_at']);
        $this->assertStringStartsWith('2026-12-18T09:30:00', $branchRow['last_active_at']);

        $this->assertSame(['id' => $onlineStore->id, 'name' => 'المتجر الإلكتروني'], $users['maya.online@example.com']['store']);
        $this->assertSame('online-manager', $users['maya.online@example.com']['role']);
        $this->assertNull($users['customer@example.com']['store']);
        $this->assertSame('customers', $users['customer@example.com']['role']);
        $this->assertNull($users['lina.admin@example.com']['store']);

        // The details read matches the list row for the same account.
        $this->getJson("/api/admin/users/{$branchManager->id}")
            ->assertOk()
            ->assertJsonPath('data.user', $branchRow);
        $this->getJson("/api/admin/users/{$onlineManagerId}")
            ->assertOk()
            ->assertJsonPath('data.user.store.id', $onlineStore->id);
        $this->getJson("/api/admin/users/{$customer->id}")
            ->assertOk()
            ->assertJsonPath('data.user.email', 'customer@example.com')
            ->assertJsonPath('data.user.store', null);

        foreach ([$list, $this->getJson("/api/admin/users/{$branchManager->id}")] as $response) {
            $body = $response->getContent();
            $this->assertStringNotContainsString('"password"', $body);
            $this->assertStringNotContainsString('remember_token', $body);
            $this->assertStringNotContainsString('session_version', $body);
        }
    }

    // #330: search takes part of the first name, last name or email; role and status filter the same list.
    public function test_admin_searches_users_by_part_of_name_or_email_and_filters_by_role_and_status(): void
    {
        $admin = $this->createStaffUser('Lina', 'Haddad', 'lina.admin@example.com', 'admin');
        Admin::query()->create(['user_id' => $admin->id]);
        $this->createStaffUser('Samira', 'Qabbani', 's.qabbani@example.com', 'customers');
        $this->createStaffUser('Omar', 'Samiri', 'omar.k@example.com', 'customers', status: 'disabled');
        $this->createStaffUser('Hadi', 'Zein', 'hadi.SAMI@example.com', 'store-manager');
        $this->createStaffUser('Rana', 'Ward', 'rana.w@example.com', 'customers');

        $this->signInPortal($admin);
        $emails = fn (string $query): array => collect($this->getJson('/api/admin/users'.$query)->assertOk()->json('data.users'))
            ->pluck('email')->sort()->values()->all();

        // "sami" is inside one first name (Samira), one last name (Samiri) and one email (hadi.SAMI@), each matching only there.
        $this->assertSame(['hadi.SAMI@example.com', 'omar.k@example.com', 's.qabbani@example.com'], $emails('?search=sami'));
        $this->assertSame(['s.qabbani@example.com'], $emails('?search=Qabb'));
        $this->assertSame(['rana.w@example.com'], $emails('?search=rana.w@'));
        $this->assertSame([], $emails('?search=nobody-matches'));

        $this->assertSame(['omar.k@example.com', 'rana.w@example.com', 's.qabbani@example.com'], $emails('?role=customers'));
        $this->assertSame(['hadi.SAMI@example.com'], $emails('?role=store-manager'));
        $this->assertSame(['omar.k@example.com'], $emails('?status=disabled'));
        $this->assertSame(['s.qabbani@example.com'], $emails('?search=sami&role=customers&status=active'));
    }

    public function test_admin_gets_404_for_a_missing_user(): void
    {
        $admin = $this->createStaffUser('Lina', 'Haddad', 'lina.admin@example.com', 'admin');
        Admin::query()->create(['user_id' => $admin->id]);

        $this->signInPortal($admin);
        $this->getJson('/api/admin/users/'.($admin->id + 999))
            ->assertNotFound()
            ->assertExactJson(['message' => 'User not found.']);
    }

    // #332: the stores manager creates each allowed role, then edits it; the list and the details read the saved values,
    // a cleared phone stays empty, an omitted optional field keeps its value, and no secret is sent back.
    public function test_admin_creates_and_edits_each_allowed_role_and_reads_them_back(): void
    {
        $admin = $this->createStaffUser('Lina', 'Haddad', 'lina.admin@example.com', 'admin');
        Admin::query()->create(['user_id' => $admin->id]);
        $branch = Store::query()->create(['name' => 'Free Branch', 'status' => 'active']);
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->signInPortal($admin);

        $expectedStore = [
            'admin' => null,
            'store-manager' => ['id' => $branch->id, 'name' => 'Free Branch'],
            'online-manager' => ['id' => $onlineStore->id, 'name' => $onlineStore->name],
            'customers' => null,
        ];
        $ids = [];
        foreach (array_keys($expectedStore) as $role) {
            $response = $this->postJson('/api/admin/users', [
                'first_name' => 'New',
                'last_name' => $role,
                'email' => "new.{$role}@example.com",
                'phone' => '0933000'.strlen($role),
                'address' => "Address of {$role}",
                'password' => 'created-pass-332',
                'password_confirmation' => 'created-pass-332',
                'role' => $role,
                'status' => 'active',
                ...($role === 'store-manager' ? ['store_id' => $branch->id] : []),
            ])->assertCreated()
                ->assertJsonPath('data.user.role', $role)
                ->assertJsonPath('data.user.store', $expectedStore[$role]);
            $this->assertStringNotContainsString('created-pass-332', $response->getContent());
            $ids[$role] = $response->json('data.user.id');
        }

        // Each account is edited on its own: name, email, a cleared phone and a status; the address is left out.
        foreach ($ids as $role => $id) {
            $this->putJson("/api/admin/users/{$id}", [
                'first_name' => 'Edited',
                'last_name' => $role,
                'email' => "edited.{$role}@example.com",
                'phone' => null,
                'role' => $role,
                'status' => $role === 'customers' ? 'disabled' : 'active',
            ])->assertOk()->assertJsonPath('data.user.email', "edited.{$role}@example.com");
        }

        $list = $this->getJson('/api/admin/users')->assertOk();
        $rows = collect($list->json('data.users'))->keyBy('id');
        foreach ($ids as $role => $id) {
            $details = $this->getJson("/api/admin/users/{$id}")->assertOk();
            $user = $details->json('data.user');
            $this->assertSame($user, $rows[$id], "{$role}: the list row matches the details");
            $this->assertSame('Edited', $user['first_name'], $role);
            $this->assertSame("Edited {$role}", $user['full_name'], $role);
            $this->assertSame("edited.{$role}@example.com", $user['email'], $role);
            $this->assertNull($user['phone'], $role);
            $this->assertSame("Address of {$role}", $user['address'], $role);
            $this->assertSame($role, $user['role'], $role);
            $this->assertSame($role === 'customers' ? 'disabled' : 'active', $user['status'], $role);
            $this->assertSame($expectedStore[$role], $user['store'], $role);
            foreach (['"password"', 'remember_token', 'session_version'] as $secret) {
                $this->assertStringNotContainsString($secret, $details->getContent(), $role);
            }
        }
        foreach (['"password"', 'remember_token', 'session_version'] as $secret) {
            $this->assertStringNotContainsString($secret, $list->getContent());
        }

        // The edited email signs in with the password chosen at creation; the old email no longer exists.
        $this->assertSame(0, User::query()->where('email', 'new.admin@example.com')->count());
        $this->signInPortal(User::query()->findOrFail($ids['admin']), 'created-pass-332');
    }

    // #332: a refusal raised after the edit started saving (a second online manager) keeps nothing of the request.
    public function test_a_refused_edit_saves_none_of_its_fields(): void
    {
        $admin = $this->createStaffUser('Lina', 'Haddad', 'lina.admin@example.com', 'admin');
        Admin::query()->create(['user_id' => $admin->id]);
        [$customer] = $this->createCustomer();
        $this->signInPortal($admin);
        $onlineId = $this->postJson('/api/admin/users', [
            'first_name' => 'Maya',
            'last_name' => 'Online',
            'email' => 'maya.online@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'online-manager',
            'status' => 'active',
        ])->assertCreated()->json('data.user.id');
        $before = $this->getJson("/api/admin/users/{$customer->id}")->assertOk()->json('data.user');

        $this->putJson("/api/admin/users/{$customer->id}", [
            'first_name' => 'Changed',
            'phone' => null,
            'role' => 'online-manager',
        ])->assertStatus(422);

        $this->assertSame($before, $this->getJson("/api/admin/users/{$customer->id}")->assertOk()->json('data.user'));
        $this->assertSame($before, collect($this->getJson('/api/admin/users')->json('data.users'))->firstWhere('id', $customer->id));
        $this->getJson("/api/admin/users/{$onlineId}")->assertOk()
            ->assertJsonPath('data.user.role', 'online-manager')
            ->assertJsonPath('data.user.store.name', 'المتجر الإلكتروني');
    }

    private function createStaffUser(string $first, string $last, string $email, string $type, ?string $phone = null, string $status = 'active'): User
    {
        return User::query()->create([
            'first_name' => $first,
            'last_name' => $last,
            'phone' => $phone,
            'email' => $email,
            'password' => 'password123',
            'type' => $type,
            'status' => $status,
        ]);
    }

    private function createCatalog(): Product
    {
        $managerUser = User::query()->create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999000002',
            'email' => 'manager@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);

        $storeManager = StoreManager::query()->create([
            'user_id' => $managerUser->id,
            'status' => 'active',
        ]);

        $store = Store::query()->create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Main Store',
            'status' => 'active',
        ]);

        $category = Category::query()->create([
            'name' => 'Handmade Decor',
        ]);

        return Product::query()->create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror',
            'old_price' => 120,
            'new_price' => 110,
            'amount' => 10,
            'status' => 'active',
        ]);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(): array
    {
        $user = User::query()->create([
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999000003',
            'email' => 'customer@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        $customer = Customer::query()->create([
            'user_id' => $user->id,
        ]);

        return [$user, $customer];
    }
}

<?php

namespace Tests\Feature\Api;

use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class StaffNavigationAccessMatrixTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_online_manager_and_admin_share_coupons_while_branch_manager_gets_403_and_keeps_session(): void
    {
        [, $customer] = $this->createCustomer('vip-coupon@example.com');
        $onlineManager = $this->createOnlineManager('online-coupons@example.com');
        [$branchManager] = $this->createStoreManagerWithStore();

        // Online manager creates both public and VIP coupons with NO Admin record in DB.
        $this->signInPortal($onlineManager);

        $publicRes = $this->postJson('/api/online-manager/coupons', [
            'name' => 'Online Welcome',
            'code' => 'ONLINE10',
            'type' => 'percentage',
            'value' => 10,
            'audience' => 'public',
            'is_active' => true,
        ])->assertCreated();
        $publicCouponId = $publicRes->json('data.coupon.id');

        $vipRes = $this->postJson('/api/online-manager/coupons', [
            'name' => 'Online VIP',
            'code' => 'VIPONLINE20',
            'type' => 'fixed',
            'value' => 20,
            'audience' => 'vip',
            'customer_ids' => [$customer->id],
            'is_active' => true,
        ])->assertCreated();
        $vipCouponId = $vipRes->json('data.coupon.id');

        $this->getJson('/api/online-manager/coupons')
            ->assertOk()
            ->assertJsonFragment(['code' => 'ONLINE10'])
            ->assertJsonFragment(['code' => 'VIPONLINE20']);

        // Branch manager is denied with 403 and keeps a valid session.
        $this->signInPortal($branchManager);
        $this->getJson('/api/online-manager/coupons')->assertForbidden();
        $this->getJson('/api/admin/coupons')->assertForbidden();
        $this->getJson('/api/staff/me')->assertOk();

        // Admin can edit coupons created by Online Manager, and Online Manager can delete them.
        $admin = $this->createAdmin('admin-coupons@example.com');
        $this->signInPortal($admin);
        $this->putJson("/api/admin/coupons/public/{$publicCouponId}", [
            'name' => 'Online Welcome Updated',
            'is_active' => false,
        ])->assertOk()->assertJsonPath('data.coupon.name', 'Online Welcome Updated');

        $this->signInPortal($onlineManager);
        $this->putJson("/api/online-manager/coupons/vip/{$vipCouponId}", [
            'is_active' => false,
        ])->assertOk()->assertJsonPath('data.coupon.is_active', false);

        $this->deleteJson("/api/online-manager/coupons/public/{$publicCouponId}")->assertOk();
        $this->deleteJson("/api/online-manager/coupons/vip/{$vipCouponId}")->assertOk();
    }

    public function test_online_manager_has_scoped_expenses_vendors_and_messages_with_role_isolation(): void
    {
        [$branchManager, , $branchStore] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createOnlineManager('online-ops@example.com');

        // Record a branch expense first.
        $this->signInPortal($branchManager);
        $this->postJson('/api/store-manager/expenses', [
            'request_key' => (string) Str::uuid(),
            'description' => 'Branch packaging supplies',
            'category' => 'supplies',
            'amount' => 15,
        ])->assertCreated();

        // Online manager records an online-store expense and sees only online-store entries.
        $this->signInPortal($onlineManager);
        $this->postJson('/api/online-manager/expenses', [
            'request_key' => (string) Str::uuid(),
            'description' => 'Online shipping boxes',
            'category' => 'supplies',
            'amount' => 25,
        ])->assertCreated();

        $this->getJson('/api/online-manager/expenses-vendors')
            ->assertOk()
            ->assertJsonFragment(['description' => 'Online shipping boxes'])
            ->assertJsonMissing(['description' => 'Branch packaging supplies']);

        $this->getJson('/api/online-manager/messages')->assertOk();

        // Cross-role denials preserve valid sessions.
        $this->getJson('/api/store-manager/expenses-vendors')->assertForbidden();
        $this->getJson('/api/store-manager/pos/products')->assertForbidden();
        $this->getJson('/api/store-manager/order-fulfillment-tasks')->assertForbidden();
        $this->getJson('/api/admin/users')->assertForbidden();
        $this->getJson('/api/admin/stores')->assertForbidden();
        $this->getJson('/api/admin/warehouse-allowances')->assertForbidden();
        $this->getJson('/api/staff/me')->assertOk();

        // Branch manager denied online-manager routes and preserves session.
        $this->signInPortal($branchManager);
        $this->getJson('/api/online-manager/expenses-vendors')->assertForbidden();
        $this->getJson('/api/online-manager/messages')->assertForbidden();
        $this->getJson('/api/online-manager/reviews')->assertForbidden();
        $this->getJson('/api/admin/users')->assertForbidden();
        $this->getJson('/api/admin/stores')->assertForbidden();
        $this->getJson('/api/staff/me')->assertOk();
    }

    public function test_daily_log_is_role_scoped_and_enforces_access_boundaries(): void
    {
        $admin = $this->createAdmin('admin-log@example.com');
        [$branchManager, , $branchStore] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createOnlineManager('online-log@example.com');
        [, $customer] = $this->createCustomer();
        $request = SpecialOrder::create(['customer_id' => $customer->id, 'description' => 'Private request']);

        // Unauthenticated gets 401.
        $this->getJson('/api/store-manager/daily-log')->assertUnauthorized();
        $this->getJson('/api/online-manager/daily-log')->assertUnauthorized();
        $this->getJson('/api/admin/daily-log')->assertUnauthorized();

        // Branch manager gets own daily log and 403 on online/admin daily logs.
        $this->signInPortal($branchManager);
        $this->getJson('/api/store-manager/daily-log?store_id='.Store::where('system_key', 'online-store')->value('id').'&section=requests')
            ->assertOk()
            ->assertJsonPath('data.store.id', $branchStore->id)
            ->assertJsonMissingPath('data.stores')
            ->assertJsonPath('data.entries', [])
            ->assertJsonPath('data.movements', []);
        $this->get('/api/store-manager/daily-log?date=invalid')->assertUnprocessable()
            ->assertJsonPath('message', 'Validation failed.')->assertJsonValidationErrors('date');
        $this->getJson('/api/online-manager/daily-log')->assertForbidden();
        $this->getJson('/api/admin/daily-log')->assertForbidden();
        $this->getJson('/api/staff/me')->assertOk();

        // Online manager gets own daily log and 403 on branch/admin daily logs.
        $this->signInPortal($onlineManager);
        $this->getJson('/api/online-manager/daily-log?section=requests&store_id='.$branchStore->id)
            ->assertOk()
            ->assertJsonPath('data.store.system_key', 'online-store')
            ->assertJsonMissingPath('data.stores')
            ->assertJsonPath('data.entries', [])
            ->assertJsonPath('data.movements', []);
        $this->getJson('/api/online-manager/daily-log?store_id=abc')->assertUnprocessable();
        $this->getJson('/api/store-manager/daily-log')->assertForbidden();
        $this->getJson('/api/admin/daily-log')->assertForbidden();
        $this->getJson('/api/staff/me')->assertOk();

        // Admin gets daily log with optional store filter and 403 on store/online routes.
        $this->signInPortal($admin);
        $this->getJson('/api/admin/daily-log')
            ->assertOk()
            ->assertJsonStructure(['data' => ['date', 'timezone', 'stores', 'entries', 'movements']])
            ->assertJsonPath('data.entries.0.id', 'custom:'.$request->id)
            ->assertJsonPath('data.entries.0.description', 'Private request')
            ->assertJsonPath('data.entries.0.store_id', null)
            ->assertJsonPath('data.selected_store_id', null);
        $this->getJson('/api/admin/daily-log?store_id='.$branchStore->id)
            ->assertOk()
            ->assertJsonPath('data.selected_store_id', $branchStore->id)
            ->assertJsonPath('data.entries', []);
        $this->getJson('/api/store-manager/daily-log')->assertForbidden();
        $this->getJson('/api/online-manager/daily-log')->assertForbidden();
        $this->getJson('/api/staff/me')->assertOk();
    }

    public function test_daily_log_rejects_managers_without_a_valid_location(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $online = $this->createOnlineManager('unassigned@example.com');
        $this->signInPortal($manager);
        $store->update(['kind' => 'online']);
        $this->getJson('/api/store-manager/daily-log')->assertForbidden()->assertJsonMissingPath('data');
        $store->update(['kind' => 'warehouse']);
        $this->getJson('/api/store-manager/daily-log')->assertForbidden()->assertJsonMissingPath('data');
        $store->update(['store_manager_id' => null]);
        $this->getJson('/api/store-manager/daily-log')->assertForbidden()->assertJsonMissingPath('data');
        $this->signInPortal($online);
        // Middleware finds the online assignment, but the manager's first assignment is now a branch.
        $onlineStore = Store::where('system_key', 'online-store')->sole();
        $onlineStore->update(['system_key' => null, 'kind' => 'physical']);
        $store->update(['store_manager_id' => $onlineStore->store_manager_id, 'system_key' => 'online-store', 'kind' => 'online']);
        $this->getJson('/api/online-manager/daily-log')->assertForbidden()->assertJsonMissingPath('data');
        Store::where('system_key', 'online-store')->update(['store_manager_id' => null]);
        $this->getJson('/api/online-manager/daily-log')->assertForbidden()->assertJsonMissingPath('data');
    }

    // #330: only the stores manager reads accounts; every other caller is refused without any account data.
    public function test_admin_user_reads_refuse_guests_customers_and_branch_and_online_managers_without_leaking_accounts(): void
    {
        $admin = $this->createAdmin('admin-users@example.com');
        [$customer] = $this->createCustomer('reader-customer@example.com');
        [$branchManager] = $this->createStoreManagerWithStore('reader-branch@example.com', 'Reader Branch');
        $onlineManager = $this->createOnlineManager('reader-online@example.com');
        $routes = ['/api/admin/users', "/api/admin/users/{$admin->id}", '/api/admin/users?search=admin-users'];
        $assertNoAccounts = function ($response): void {
            $body = $response->getContent();
            $this->assertStringNotContainsString('admin-users@example.com', $body);
            $this->assertStringNotContainsString('reader-branch@example.com', $body);
            $this->assertNull($response->json('data'));
        };

        foreach ($routes as $route) {
            $assertNoAccounts($this->getJson($route)->assertUnauthorized());
        }

        $this->signInPortal($customer);
        foreach ($routes as $route) {
            $assertNoAccounts($this->getJson($route)->assertUnauthorized());
        }

        foreach ([$branchManager, $onlineManager] as $manager) {
            $this->signInPortal($manager);
            foreach ($routes as $route) {
                $assertNoAccounts($this->getJson($route)->assertForbidden());
            }
            $this->getJson('/api/staff/me')->assertOk();
        }

        $this->signInPortal($admin);
        $this->getJson("/api/admin/users/{$admin->id}")->assertOk()->assertJsonPath('data.user.email', 'admin-users@example.com');
    }

    private function createOnlineManager(string $email): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => $email,
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * Invalid input on admin endpoints must come back as 422 with an errors
 * object, not as the generic 500 of PortalController::respond().
 */
class AdminValidationErrorsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_create_user_with_taken_email_returns_422(): void
    {
        $adminUser = $this->createAdmin();

        $this->signInPortal($adminUser);

        $this->postJson('/api/admin/users', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'email' => 'admin@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'customer',
            'status' => 'active',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['email']);
    }

    public function test_create_store_without_manager_id_returns_422(): void
    {
        $adminUser = $this->createAdmin();

        $this->signInPortal($adminUser);

        $this->postJson('/api/admin/stores', [
            'name' => 'Damascus Crafts',
            'status' => 'active',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['manager_id']);
    }

    /**
     * #331: a refused store form creates nothing; each field error is named.
     */
    public function test_create_store_refuses_a_missing_or_unknown_manager_a_bad_email_or_status(): void
    {
        $adminUser = $this->createAdmin();
        [, $storeManager] = $this->createStoreManagerWithStore('manager@example.com', 'Existing Branch');
        $this->signInPortal($adminUser);
        $before = Store::query()->count();
        $valid = ['name' => 'Refused Branch', 'manager_id' => $storeManager->id, 'status' => 'active'];

        foreach ([
            'manager_id' => [...$valid, 'manager_id' => null],
            'manager_id ' => [...$valid, 'manager_id' => StoreManager::query()->max('id') + 100],
            'email' => [...$valid, 'email' => 'not-an-email'],
            'status' => [...$valid, 'status' => 'archived'],
        ] as $field => $payload) {
            $this->postJson('/api/admin/stores', $payload)
                ->assertStatus(422)
                ->assertJsonPath('message', 'Validation failed.')
                ->assertJsonValidationErrors([trim($field)]);
        }

        $this->assertSame($before, Store::query()->count());
        $this->assertNotContains('Refused Branch', collect($this->getJson('/api/admin/stores')->json('data.stores'))->pluck('name'));
    }

    /**
     * #331: a refused store edit keeps every saved value and the manager link.
     */
    public function test_update_store_refuses_bad_values_and_keeps_the_saved_branch(): void
    {
        $adminUser = $this->createAdmin();
        [, $storeManager, $store] = $this->createStoreManagerWithStore('manager@example.com', 'Kept Branch');
        $this->signInPortal($adminUser);
        $before = $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store');

        foreach ([
            'manager_id' => ['manager_id' => StoreManager::query()->max('id') + 100, 'name' => 'Changed'],
            'email' => ['email' => 'not-an-email', 'phone' => '0100000000'],
            'status' => ['status' => 'archived'],
            'name' => ['name' => '', 'description' => 'Changed'],
        ] as $field => $payload) {
            $this->putJson('/api/admin/stores/'.$store->id, $payload)
                ->assertStatus(422)
                ->assertJsonValidationErrors([$field]);
        }

        $after = $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store');
        $this->assertSame($before, $after);
        $this->assertSame($storeManager->id, $after['manager']['store_manager_id']);
    }

    /**
     * #331, ADR 0014: only the stores manager (admin) with a staff session and CSRF reaches
     * the store routes; every refusal leaves the branch as it was.
     */
    /**
     * #334: the power button's route takes only `active` or `disabled`. Before the rule an
     * unknown value was saved as `active`, so a disabled branch came back on.
     */
    public function test_store_status_route_refuses_values_other_than_active_or_disabled(): void
    {
        $adminUser = $this->createAdmin();
        [, , $store] = $this->createStoreManagerWithStore('manager@example.com', 'Disabled Branch');
        $store->forceFill(['status' => 'disabled'])->save();
        $this->signInPortal($adminUser);
        $before = $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store');

        foreach ([['status' => 'archived'], ['status' => 'Active'], ['status' => ''], ['status' => null], []] as $payload) {
            $this->postJson('/api/admin/stores/'.$store->id.'/status', $payload)
                ->assertStatus(422)
                ->assertJsonValidationErrors(['status']);
        }

        $this->assertSame($before, $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store'));
        $listed = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->firstWhere('id', $store->id);
        $this->assertSame('disabled', $listed['status']);
    }

    public function test_store_routes_refuse_guests_customers_other_managers_and_missing_csrf(): void
    {
        $adminUser = $this->createAdmin();
        [$branchManager, $storeManager, $store] = $this->createStoreManagerWithStore('manager@example.com', 'Guarded Branch');
        [$customer] = $this->createCustomer();
        $onlineUser = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $onlineProfile = StoreManager::query()->create(['user_id' => $onlineUser->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $onlineProfile->id]);

        $snapshot = fn (): array => [
            Store::query()->count(),
            $store->fresh()->only(['name', 'status', 'phone', 'store_manager_id']),
        ];
        $before = $snapshot();
        $attempts = function (int $status) use ($store, $storeManager): void {
            $this->getJson('/api/admin/stores')->assertStatus($status);
            $this->getJson('/api/admin/stores/'.$store->id)->assertStatus($status);
            $this->postJson('/api/admin/stores', ['name' => 'Intruder Branch', 'manager_id' => $storeManager->id, 'status' => 'active'])
                ->assertStatus($status);
            $this->putJson('/api/admin/stores/'.$store->id, ['name' => 'Renamed', 'phone' => null])->assertStatus($status);
            $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'disabled'])->assertStatus($status);
        };

        $attempts(401);
        $this->assertSame($before, $snapshot(), 'guest');

        foreach (['customer' => [$customer, 401], 'branch manager' => [$branchManager, 403], 'online manager' => [$onlineUser, 403]] as $who => [$user, $status]) {
            $this->signInPortal($user);
            $attempts($status);
            $this->assertSame($before, $snapshot(), $who);
        }

        $this->signInPortal($adminUser);
        $this->withoutHeader('X-XSRF-TOKEN');
        $this->postJson('/api/admin/stores', ['name' => 'Intruder Branch', 'manager_id' => $storeManager->id, 'status' => 'active'])
            ->assertStatus(419);
        $this->putJson('/api/admin/stores/'.$store->id, ['name' => 'Renamed'])->assertStatus(419);
        $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'disabled'])->assertStatus(419);
        $this->assertSame($before, $snapshot(), 'missing CSRF');
    }

    private function createAdmin(): User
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

        return $adminUser;
    }

    /**
     * #334: only an admin with a valid session and CSRF token changes a branch's status. The
     * refusals run in the enable direction on a disabled branch (including the branch's own
     * manager), and an admin read afterwards shows the branch and its manager unchanged.
     */
    public function test_store_status_route_refuses_non_admins_and_missing_csrf_and_changes_nothing(): void
    {
        $adminUser = $this->createAdmin();
        [$branchManager, , $store] = $this->createStoreManagerWithStore('manager@example.com', 'Paused Branch');
        $store->forceFill(['status' => 'disabled'])->save();
        [$customer] = $this->createCustomer();
        $onlineUser = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $onlineProfile = StoreManager::query()->create(['user_id' => $onlineUser->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $onlineProfile->id]);

        $adminReads = function () use ($adminUser, $store, $branchManager): array {
            $this->signInPortal($adminUser);

            return [
                $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store'),
                collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->firstWhere('id', $store->id),
                $this->getJson('/api/admin/users/'.$branchManager->id)->assertOk()->json('data.user.status'),
            ];
        };
        $before = $adminReads();
        $this->assertSame('disabled', $before[0]['status']);

        // A guest: no session cookie and no CSRF header.
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'active'])->assertUnauthorized();
        foreach (['customer' => [$customer, 401], 'branch manager' => [$branchManager, 403], 'online manager' => [$onlineUser, 403]] as $who => [$user, $status]) {
            $this->signInPortal($user);
            $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'active'])->assertStatus($status);
            $this->assertSame('disabled', $store->fresh()->status, $who);
        }

        $this->signInPortal($adminUser);
        $this->withoutHeader('X-XSRF-TOKEN');
        $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'active'])->assertStatus(419);

        $this->assertSame($before, $adminReads());
    }
}

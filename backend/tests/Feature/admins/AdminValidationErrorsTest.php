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

    public function test_branch_hours_must_end_after_opening_even_when_only_one_time_changes(): void
    {
        $admin = $this->createAdmin();
        [, $manager, $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($admin)->withHeader('Accept-Language', 'en');
        $url = '/api/admin/stores/'.$store->id;
        $this->putJson($url, ['visit' => ['opens' => '08:00', 'closes' => '14:00']])->assertOk();
        $before = $this->getJson($url)->assertOk()->json('data.store');

        foreach ([
            ['opens' => '14:00'],
            ['closes' => '07:59'],
            ['opens' => '23:00', 'closes' => '01:00'],
        ] as $visit) {
            $this->putJson($url, ['visit' => $visit, 'phone' => '123'])->assertUnprocessable()
                ->assertJsonValidationErrors(['visit.closes']);
        }

        $this->postJson('/api/admin/stores', [
            'name' => 'Invalid', 'manager_id' => $manager->id, 'status' => 'active', 'visit' => ['closes' => '10:00'],
        ])->assertUnprocessable()->assertJsonValidationErrors(['visit.closes'])
            ->assertJson(['errors' => ['visit.closes' => ['Closing time must be after opening time.']]]);

        $this->assertSame($before, $this->getJson($url)->assertOk()->json('data.store'));
        $this->getJson('/api/admin/stores')->assertOk()->assertJsonCount(1, 'data.stores');
    }

    public function test_one_rejected_branch_save_lists_the_hours_error_with_every_other_error(): void
    {
        $admin = $this->createAdmin();
        [, $manager, $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($admin)->withHeader('Accept-Language', 'ar');
        $url = '/api/admin/stores/'.$store->id;
        $this->putJson($url, ['visit' => ['opens' => '10:00', 'closes' => '14:00']])->assertOk();

        // A partial edit is checked against the stored opening time.
        $this->putJson($url, ['phone' => str_repeat('9', 256), 'visit' => ['lat' => 95, 'lng' => 36, 'closes' => '09:00']])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['phone', 'visit.lat', 'visit.closes'])
            ->assertJsonPath('errors', fn (array $errors) => preg_match('/\p{Arabic}/u', $errors['visit.closes'][0]) === 1);

        $this->postJson('/api/admin/stores', [
            'name' => 'Invalid', 'manager_id' => $manager->id, 'status' => 'active',
            'visit' => ['lat' => 95, 'lng' => 36, 'opens' => '12:00', 'closes' => '11:00'],
        ])->assertUnprocessable()->assertJsonValidationErrors(['visit.lat', 'visit.closes']);

        // A malformed time reports its format only, not a comparison it cannot make.
        $this->putJson($url, ['visit' => ['closes' => '25:00']])->assertUnprocessable()
            ->assertJsonPath('errors', ['visit.closes' => ['حدّد وقت إغلاق صالحاً.']]);
    }

    public function test_invalid_branch_visit_fields_reject_the_whole_edit_in_the_staff_language(): void
    {
        $admin = $this->createAdmin();
        [, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($admin);
        $url = '/api/admin/stores/'.$store->id;
        $this->putJson($url, ['visit' => [
            'lat' => -90, 'lng' => 180, 'opens' => '08:00', 'closes' => '14:00', 'off' => [5],
        ]])->assertOk();
        $before = $this->getJson($url)->assertOk()->json('data.store');

        foreach ([
            ['lat', ['lat' => -90.01, 'lng' => 0]],
            ['lng', ['lat' => 0, 'lng' => 181]],
            ['lat', ['lng' => 0]],
            ['lng', ['lat' => null]],
            ['lat', ['lat' => null, 'lng' => 33]],
            ['opens', ['opens' => null]],
            ['closes', ['closes' => '24:00']],
            ['off', ['off' => [0, 1, 2, 3, 4, 5, 6]]],
            ['off', ['off' => [7]]],
            ['off', ['off' => [1, 1]]],
            ['off', ['off' => [true]]],
            ['off', ['off' => 'Friday']],
            ['name_en', ['name_en' => str_repeat('a', 256)]],
            ['address_en', ['address_en' => ['invalid']]],
            ['description_en', ['description_en' => 1]],
        ] as [$field, $visit]) {
            $response = $this->withHeader('Accept-Language', 'ar')->putJson($url, [
                'name' => 'Refused', 'visit' => $visit,
            ])->assertUnprocessable()->assertJsonValidationErrors(['visit.'.$field]);
            $this->assertMatchesRegularExpression('/\p{Arabic}/u', $response->json('errors')['visit.'.$field][0]);
        }

        $this->assertSame($before, $this->getJson($url)->assertOk()->json('data.store'));
    }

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
            'missing manager' => ['manager_id', [...$valid, 'manager_id' => null]],
            'unknown manager' => ['manager_id', [...$valid, 'manager_id' => StoreManager::query()->max('id') + 100]],
            'bad email' => ['email', [...$valid, 'email' => 'not-an-email']],
            'unknown status' => ['status', [...$valid, 'status' => 'archived']],
        ] as $case => [$field, $payload]) {
            $this->postJson('/api/admin/stores', $payload)
                ->assertStatus(422)
                ->assertJsonPath('message', 'Validation failed.')
                ->assertJsonValidationErrors([$field]);
            $this->assertSame($before, Store::query()->count(), $case);
        }

        $this->assertSame($before, Store::query()->count());
        $names = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->pluck('name');
        $this->assertContains('Existing Branch', $names);
        $this->assertNotContains('Refused Branch', $names);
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

    /**
     * #332: a refused new account is not created; each refusal names its field and never echoes the password.
     */
    public function test_create_user_refuses_a_taken_email_bad_role_password_or_status_and_creates_nothing(): void
    {
        $adminUser = $this->createAdmin();
        $this->signInPortal($adminUser);
        $before = User::query()->count();
        $valid = [
            'first_name' => 'Refused',
            'last_name' => 'Account',
            'email' => 'refused@example.com',
            'password' => 'secret-pass-332',
            'password_confirmation' => 'secret-pass-332',
            'role' => 'customers',
            'status' => 'active',
        ];

        foreach ([
            'taken email' => ['email', [...$valid, 'email' => 'admin@example.com']],
            'unknown role' => ['role', [...$valid, 'role' => 'owner']],
            'short password' => ['password', [...$valid, 'password' => 'short7!', 'password_confirmation' => 'short7!']],
            'mismatched confirmation' => ['password', [...$valid, 'password_confirmation' => 'secret-pass-333']],
            'unknown status' => ['status', [...$valid, 'status' => 'archived']],
        ] as $case => [$field, $payload]) {
            $response = $this->postJson('/api/admin/users', $payload)
                ->assertStatus(422)
                ->assertJsonPath('message', 'Validation failed.')
                ->assertJsonValidationErrors([$field]);
            $this->assertStringNotContainsString($payload['password'], $response->getContent(), $case);
        }

        $this->assertSame($before, User::query()->count());
        $emails = collect($this->getJson('/api/admin/users')->assertOk()->json('data.users'))->pluck('email');
        $this->assertContains('admin@example.com', $emails);
        $this->assertNotContains('refused@example.com', $emails);
    }

    /**
     * #332: a refused edit keeps every saved value, also the valid fields sent with it; a missing account is 404.
     */
    public function test_update_user_refuses_bad_values_and_keeps_the_saved_account(): void
    {
        $adminUser = $this->createAdmin();
        [$customer] = $this->createCustomer('kept@example.com');
        $this->signInPortal($adminUser);
        $before = $this->getJson('/api/admin/users/'.$customer->id)->assertOk()->json('data.user');

        foreach ([
            'email' => ['email' => 'admin@example.com', 'first_name' => 'Changed'],
            'role' => ['role' => 'owner', 'phone' => null],
            'status' => ['status' => 'archived', 'last_name' => 'Changed'],
            'first_name' => ['first_name' => '', 'phone' => '0900000000'],
        ] as $field => $payload) {
            $this->putJson('/api/admin/users/'.$customer->id, $payload)
                ->assertStatus(422)
                ->assertJsonValidationErrors([$field]);
        }

        $this->assertSame($before, $this->getJson('/api/admin/users/'.$customer->id)->assertOk()->json('data.user'));
        $this->assertSame($before, collect($this->getJson('/api/admin/users')->json('data.users'))->firstWhere('id', $customer->id));

        $this->putJson('/api/admin/users/'.(User::query()->max('id') + 100), ['first_name' => 'Ghost'])
            ->assertNotFound()
            ->assertExactJson(['message' => 'User not found.']);
    }

    /**
     * #332, ADR 0014: only the stores manager (admin) with a staff session and CSRF creates or edits accounts;
     * every refusal leaves the accounts as they were.
     */
    public function test_user_write_routes_refuse_guests_customers_other_managers_and_missing_csrf(): void
    {
        $adminUser = $this->createAdmin();
        [$branchManager] = $this->createStoreManagerWithStore('manager@example.com', 'Guarded Branch');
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
            User::query()->count(),
            User::query()->orderBy('id')->get(['id', 'first_name', 'type', 'status', 'phone'])->toArray(),
        ];
        $before = $snapshot();
        $newAccount = [
            'first_name' => 'Intruder',
            'last_name' => 'Account',
            'email' => 'intruder@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'role' => 'admin',
            'status' => 'active',
        ];
        $attempts = function (int $status) use ($customer, $newAccount): void {
            $this->postJson('/api/admin/users', $newAccount)->assertStatus($status);
            $this->putJson('/api/admin/users/'.$customer->id, ['first_name' => 'Renamed', 'role' => 'admin', 'phone' => null])
                ->assertStatus($status);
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
        $attempts(419);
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

<?php

namespace Tests\Feature\Auth;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class PortalLoginTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_login_me_and_logout_use_scoped_cookies(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->withHeader('Origin', 'http://localhost');
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie')->assertNoContent();
        $session = $bootstrap->getCookie('damascene_customer_session', false)->getValue();
        $xsrf = $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue();
        $this->withUnencryptedCookie('damascene_customer_session', $session)->withCredentials();
        $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123'])->assertStatus(419);
        $login = $this->withHeader('X-XSRF-TOKEN', $xsrf)
            ->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123'])
            ->assertOk()->assertJsonPath('data.user.id', $user->id)
            ->assertJsonMissingPath('data.token')
            ->assertJsonMissingPath('data.user.actor_profile_id')
            ->assertJsonMissingPath('data.user.store_id');
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie('XSRF-CUSTOMER', false)->getValue());
        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.id', $user->id);
        $this->getJson('/api/customers/account')->assertOk();
        $this->withHeader('X-XSRF-TOKEN', 'invalid')->putJson('/api/customers/profile', ['first_name' => 'Blocked'])->assertStatus(419);
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie('XSRF-CUSTOMER', false)->getValue());
        $this->postJson('/api/customers/logout')->assertNoContent();
        $this->getJson('/api/customers/me')->assertUnauthorized();
    }

    public function test_wrong_portal_and_disabled_accounts_do_not_destroy_the_guest_session(): void
    {
        $admin = User::factory()->create(['type' => 'admin', 'password' => 'password123']);
        Admin::create(['user_id' => $admin->id]);
        $customer = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $customer->id]);
        $disabled = User::factory()->create(['type' => 'customers', 'status' => 'disabled', 'password' => 'password123']);
        $this->withHeader('Origin', 'http://localhost');
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
        $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue())->withCredentials();
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
        $this->postJson('/api/customers/login', ['email' => $disabled->email, 'password' => 'wrong'])->assertUnauthorized();
        $this->postJson('/api/customers/login', ['email' => $disabled->email, 'password' => 'password123'])
            ->assertForbidden()->assertJsonPath('code', 'account_disabled');
        $this->postJson('/api/customers/login', ['email' => $admin->email, 'password' => 'password123'])
            ->assertForbidden()->assertJsonPath('code', 'wrong_portal')->assertJsonPath('login_url', '/staff/login');
        $this->postJson('/api/customers/login', ['email' => $customer->email, 'password' => 'password123'])
            ->assertOk()->assertJsonPath('data.user.id', $customer->id);
    }

    /** PHP compares a password with a NUL byte but refuses to hash one, so only an unknown address could fail on it. */
    #[TestWith(['customers', 'customers', 'XSRF-CUSTOMER'])]
    #[TestWith(['staff', 'admin', 'XSRF-STAFF'])]
    public function test_a_password_with_a_nul_byte_does_not_tell_who_has_an_account(string $portal, string $type, string $csrf): void
    {
        User::factory()->create(['email' => 'known@example.com', 'type' => $type, 'password' => 'password123']);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get("/sanctum/{$portal}/csrf-cookie")->assertNoContent();
        $cookie = $portal === 'customers' ? 'damascene_customer_session' : 'damascene_staff_session';
        $this->withUnencryptedCookie($cookie, $bootstrap->getCookie($cookie, false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie($csrf, false)->getValue());

        foreach (['known@example.com', 'unknown@example.com'] as $email) {
            $this->postJson("/api/{$portal}/login", ['email' => $email, 'password' => "a\0b"])
                ->assertUnauthorized()->assertExactJson(['message' => 'Invalid credentials.']);
        }
    }

    public function test_customer_and_staff_sessions_coexist_and_logout_is_scoped(): void
    {
        $customer = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $customer->id]);
        $admin = User::factory()->create(['type' => 'admin', 'password' => 'password123']);
        $adminProfile = Admin::create(['user_id' => $admin->id]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        foreach (['customers' => $customer, 'staff' => $admin] as $scope => $user) {
            $cookieName = $scope === 'customers' ? 'damascene_customer_session' : 'damascene_staff_session';
            $csrfName = $scope === 'customers' ? 'XSRF-CUSTOMER' : 'XSRF-STAFF';
            $bootstrap = $this->get('/sanctum/'.$scope.'/csrf-cookie')->assertNoContent();
            $this->withUnencryptedCookie($cookieName, $bootstrap->getCookie($cookieName, false)->getValue());
            $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie($csrfName, false)->getValue());
            $login = $this->postJson('/api/'.$scope.'/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();
            $this->withUnencryptedCookie($cookieName, $login->getCookie($cookieName, false)->getValue());
            if ($scope === 'customers') {
                $customerCsrf = $login->getCookie($csrfName, false)->getValue();
            }
        }
        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.id', $customer->id);
        $this->getJson('/api/staff/me')->assertOk()
            ->assertJsonPath('data.user.id', $admin->id)
            ->assertJsonPath('data.user.actor_profile_id', $adminProfile->id)
            ->assertJsonPath('data.user.store_id', null);
        $this->withHeader('X-XSRF-TOKEN', $customerCsrf)->postJson('/api/customers/logout')->assertNoContent();
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->getJson('/api/staff/me')->assertOk()->assertJsonPath('data.user.id', $admin->id);
    }

    public function test_staff_cookie_authenticates_dashboard_and_preserves_role_denial(): void
    {
        $admin = User::factory()->create(['type' => 'admin', 'password' => 'password123']);
        Admin::create(['user_id' => $admin->id]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/staff/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie('damascene_staff_session', $bootstrap->getCookie('damascene_staff_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-STAFF', false)->getValue());
        $login = $this->postJson('/api/staff/login', ['email' => $admin->email, 'password' => 'password123'])->assertOk();
        $this->withUnencryptedCookie('damascene_staff_session', $login->getCookie('damascene_staff_session', false)->getValue());
        $this->getJson('/api/admin/dashboard')->assertOk();
        $this->getJson('/api/store-manager/dashboard')->assertForbidden();
        $this->getJson('/api/staff/me')->assertOk()->assertJsonPath('data.user.id', $admin->id);
        $this->withHeader('X-XSRF-TOKEN', 'invalid')->putJson('/api/admin/profile', [])->assertStatus(419);
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie('XSRF-STAFF', false)->getValue());
        $this->postJson('/api/staff/logout')->assertNoContent();
        $this->getJson('/api/admin/dashboard')->assertUnauthorized();
    }

    public function test_staff_identity_contains_authoritative_store_association_fingerprint(): void
    {
        $manager = User::factory()->create(['type' => 'store-manager', 'password' => 'password123']);
        $managerProfile = StoreManager::create(['user_id' => $manager->id, 'status' => 'active']);
        $store = Store::create([
            'store_manager_id' => $managerProfile->id,
            'name' => 'Assigned Store',
            'status' => 'active',
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/staff/me')->assertOk()
            ->assertJsonPath('data.user.id', $manager->id)
            ->assertJsonPath('data.user.type', 'store-manager')
            ->assertJsonPath('data.user.actor_profile_id', $managerProfile->id)
            ->assertJsonPath('data.user.store_id', $store->id);
    }

    public function test_staff_idle_deadlines_follow_remember_setting(): void
    {
        $this->travelTo(now()->startOfSecond());
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        foreach ([false => 8, true => 168] as $remember => $hours) {
            $admin = User::factory()->create(['type' => 'admin', 'password' => 'password123']);
            Admin::create(['user_id' => $admin->id]);
            $bootstrap = $this->get('/sanctum/staff/csrf-cookie')->assertNoContent();
            $this->withUnencryptedCookie('damascene_staff_session', $bootstrap->getCookie('damascene_staff_session', false)->getValue());
            $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-STAFF', false)->getValue());
            $login = $this->postJson('/api/staff/login', ['email' => $admin->email, 'password' => 'password123', 'remember' => (bool) $remember])->assertOk();
            $this->assertSame(now()->addHours($hours)->toDateTimeString(), DB::table('sessions')->where('user_id', $admin->id)->value('expires_at'));
            $this->withUnencryptedCookie('damascene_staff_session', $login->getCookie('damascene_staff_session', false)->getValue());
            $this->travel($hours)->hours();
            $this->getJson('/api/staff/me')->assertUnauthorized();
        }
    }

    public function test_customer_remember_setting_controls_idle_deadline_and_cookie_persistence(): void
    {
        $this->travelTo(now()->startOfSecond());
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
        $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
        $login = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123', 'remember' => true])->assertOk();
        $row = DB::table('sessions')->where('user_id', $user->id)->first();
        $this->assertEquals(now()->addDays(30)->toDateTimeString(), $row->expires_at);
        $this->assertTrue((bool) $row->remembered);
        $this->assertGreaterThan(now()->addDays(29)->timestamp, $login->getCookie('damascene_customer_session', false)->getExpiresTime());
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        $this->travel(30)->days();
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->withHeader('X-XSRF-TOKEN', 'invalid')->putJson('/api/customers/profile', ['first_name' => 'Blocked'])->assertUnauthorized();
    }

    public function test_standard_customer_session_expires_at_24_hours(): void
    {
        $this->travelTo(now()->startOfSecond());
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->bootstrapCustomerCsrf();
        $login = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();
        $this->assertSame(0, $login->getCookie('damascene_customer_session', false)->getExpiresTime());
        $this->assertSame(now()->addDay()->toDateTimeString(), DB::table('sessions')->where('user_id', $user->id)->value('expires_at'));
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        $this->travel(23)->hours();
        $this->getJson('/api/customers/me')->assertOk();
        $this->travel(1)->hour();
        $this->getJson('/api/customers/me')->assertUnauthorized();
    }

    public function test_customer_activity_renews_remembered_deadline_but_me_does_not(): void
    {
        $this->travelTo(now()->startOfSecond());
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
        $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
        $login = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123', 'remember' => true])->assertOk();
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        $original = DB::table('sessions')->where('user_id', $user->id)->value('expires_at');
        $this->travel(30)->minutes();
        $early = $this->getJson('/api/customers/account')->assertOk();
        $early->assertCookieMissing('damascene_customer_session');
        $this->travel(2)->hours();
        $this->getJson('/api/customers/me')->assertOk();
        $extended = DB::table('sessions')->where('user_id', $user->id)->value('expires_at');
        $this->assertNotSame($original, $extended);
        $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->assertSame($extended, DB::table('sessions')->where('user_id', $user->id)->value('expires_at'));
        $response = $this->getJson('/api/customers/account')->assertOk();
        $this->assertEquals(now()->addDays(30)->toDateTimeString(), DB::table('sessions')->where('user_id', $user->id)->value('expires_at'));
        $response->assertCookie('damascene_customer_session')->assertCookie('XSRF-CUSTOMER');
    }

    public function test_failed_login_transaction_does_not_publish_or_persist_a_grant(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
        $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
        User::updating(function (): void {
            throw new \RuntimeException('injected failure');
        });
        $response = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123'])->assertStatus(500);
        $response->assertCookieMissing('damascene_customer_session')->assertCookieMissing('XSRF-CUSTOMER');
        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
        $this->assertDatabaseCount('sessions', 1);
    }

    public function test_signed_in_scope_does_not_authenticate_a_different_identity(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
        $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
        $login = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie('XSRF-CUSTOMER', false)->getValue());
        $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'wrong'])->assertOk();
        $this->postJson('/api/customers/login', ['email' => 'other@example.com'])->assertStatus(409)->assertJsonPath('code', 'already_authenticated');
        $this->getJson('/api/customers/me')->assertOk()->assertJsonPath('data.user.id', $user->id);
        $this->assertDatabaseCount('sessions', 1);
    }

    public function test_password_change_commits_revocation_and_expires_current_cookie(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'password' => 'password123']);
        Customer::create(['user_id' => $user->id]);
        $token = $user->createToken('device');
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
        $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
        $login = $this->postJson('/api/customers/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie('XSRF-CUSTOMER', false)->getValue());
        $response = $this->putJson('/api/customers/profile/password', [
            'current_password' => 'password123', 'password' => 'newpassword123', 'password_confirmation' => 'newpassword123',
        ])->assertOk();
        $this->assertTrue(Hash::check('newpassword123', $user->fresh()->password));
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $token->accessToken->id]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
        $this->assertLessThan(now()->timestamp, $response->getCookie('damascene_customer_session', false)->getExpiresTime());
        $this->getJson('/api/customers/me')->assertUnauthorized();
    }

    public function test_registration_requires_customer_csrf_without_signing_in(): void
    {
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
        $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue());
        $data = [
            'name' => 'New Customer', 'phone' => '0999999999', 'email' => 'new@example.com',
            'password' => 'password123', 'password_confirmation' => 'password123', 'address' => 'Damascus',
        ];
        $this->postJson('/api/customers/register', $data)->assertStatus(419);
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
        $this->postJson('/api/customers/register', $data)->assertStatus(202);
        $this->getJson('/api/customers/me')->assertUnauthorized();
    }
}

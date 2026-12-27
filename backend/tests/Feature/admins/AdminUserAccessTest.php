<?php

namespace Tests\Feature\admins;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #333: the account status route, the password reset route and the role change in PUT /users/{user}.
 * Every refusal is checked by reading the account again.
 */
class AdminUserAccessTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_the_status_route_accepts_only_active_or_disabled(): void
    {
        $admin = $this->createAdmin();
        [$customer] = $this->createCustomer('target@example.com');
        $customer->forceFill(['status' => 'disabled'])->save();
        $this->signInPortal($admin);

        foreach (['archived', 'enabled', 'Active', '', null] as $refused) {
            $this->postJson("/api/admin/users/{$customer->id}/status", ['status' => $refused])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['status']);
            $this->getJson("/api/admin/users/{$customer->id}")->assertOk()->assertJsonPath('data.user.status', 'disabled');
        }

        $this->postJson("/api/admin/users/{$customer->id}/status", ['status' => 'active'])
            ->assertOk()
            ->assertJsonPath('data.user.status', 'active');
        $this->getJson("/api/admin/users/{$customer->id}")->assertJsonPath('data.user.status', 'active');
    }

    public function test_an_admin_cannot_lock_themselves_out_from_the_users_page(): void
    {
        $admin = $this->createAdmin();
        $this->signInPortal($admin);
        $own = "/api/admin/users/{$admin->id}";
        $before = $admin->fresh()->getAttributes();

        foreach ([
            [$own.'/status', 'postJson', ['status' => 'disabled']],
            [$own.'/reset-password', 'postJson', ['password' => 'new-password-1', 'password_confirmation' => 'new-password-1']],
            [$own, 'putJson', ['status' => 'disabled']],
            [$own, 'putJson', ['role' => 'customers']],
        ] as [$address, $method, $fields]) {
            $this->{$method}($address, $fields)->assertConflict()->assertExactJson([
                'code' => 'own_account',
                'message' => 'You cannot disable your own account, or change its role or password here.',
            ]);
            $now = $admin->fresh()->getAttributes();
            $this->assertSame(array_diff_key($before, ['last_active_at' => 1, 'updated_at' => 1]), array_diff_key($now, ['last_active_at' => 1, 'updated_at' => 1]));
        }

        // The form sends every field again, and the rest of it is theirs to change.
        $this->putJson($own, ['first_name' => 'Nour', 'role' => 'admin', 'status' => 'active'])->assertOk()->assertJsonPath('data.user.first_name', 'Nour');
        $this->postJson($own.'/status', ['status' => 'active'])->assertOk();
    }

    public function test_a_refused_password_reset_changes_nothing_and_no_response_holds_the_password(): void
    {
        $admin = $this->createAdmin();
        $target = $this->createAdmin('target@example.com');
        $this->signInPortal($admin);
        $missing = User::query()->max('id') + 100;

        foreach ([
            'too short' => ['password' => 'short12', 'password_confirmation' => 'short12'],
            'mismatched' => ['password' => 'refused-pass-1', 'password_confirmation' => 'refused-pass-2'],
            'missing' => ['password_confirmation' => 'refused-pass-3'],
        ] as $case => $body) {
            $response = $this->postJson("/api/admin/users/{$target->id}/reset-password", $body)
                ->assertStatus(422)
                ->assertJsonValidationErrors(['password']);
            foreach ($body as $sent) {
                $this->assertStringNotContainsString($sent, $response->getContent(), $case);
            }
        }
        $this->postJson("/api/admin/users/{$missing}/reset-password", ['password' => 'new-password-1', 'password_confirmation' => 'new-password-1'])
            ->assertNotFound()
            ->assertExactJson(['message' => 'User not found.']);

        // The old password still signs in; none of the refused ones does.
        $this->signInPortal($target);
        foreach (['short12', 'refused-pass-1', 'refused-pass-2'] as $refused) {
            $this->assertLoginRefused($target, $refused);
        }

        $this->signInPortal($admin);
        $response = $this->postJson("/api/admin/users/{$target->id}/reset-password", ['password' => 'new-password-1', 'password_confirmation' => 'new-password-1'])
            ->assertOk()
            ->assertJsonPath('data', []);
        $this->assertStringNotContainsString('new-password-1', $response->getContent());

        $this->signInPortal($target, 'new-password-1');
        $this->assertLoginRefused($target, 'password123');
    }

    public function test_a_refused_role_change_keeps_the_account(): void
    {
        $admin = $this->createAdmin();
        [$customer] = $this->createCustomer('target@example.com');
        $this->signInPortal($admin);
        $missing = User::query()->max('id') + 100;

        foreach (['superuser', 'customer', '', ['admin']] as $refused) {
            $this->putJson("/api/admin/users/{$customer->id}", ['role' => $refused])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['role']);
            $this->getJson("/api/admin/users/{$customer->id}")->assertOk()
                ->assertJsonPath('data.user.role', 'customers')
                ->assertJsonPath('data.user.status', 'active');
        }
        $this->putJson("/api/admin/users/{$missing}", ['role' => 'admin'])
            ->assertNotFound()
            ->assertExactJson(['message' => 'User not found.']);
        $this->postJson("/api/admin/users/{$missing}/status", ['status' => 'disabled'])
            ->assertNotFound()
            ->assertExactJson(['message' => 'User not found.']);
        $this->assertNull(User::query()->find($missing));
    }

    /**
     * ADR 0014: the three writes need a staff session of an admin and the session's CSRF token.
     */
    public function test_the_writes_need_an_admin_session_and_its_csrf_token(): void
    {
        $admin = $this->createAdmin();
        [$customer] = $this->createCustomer('target@example.com');
        [$manager] = $this->createStoreManagerWithStore('manager@example.com', 'Main Store');
        $writes = [
            'status' => ['post', "/api/admin/users/{$customer->id}/status", ['status' => 'disabled']],
            'reset' => ['post', "/api/admin/users/{$customer->id}/reset-password", ['password' => 'new-password-1', 'password_confirmation' => 'new-password-1']],
            'role' => ['put', "/api/admin/users/{$customer->id}", ['role' => 'admin']],
        ];

        foreach ($writes as [$method, $url, $body]) {
            // A branch manager's staff session is refused by the admin role check.
            $this->signInPortal($manager);
            $this->json($method, $url, $body)->assertForbidden();
            // A customer session is not a staff session.
            $this->signInPortal($customer);
            $this->json($method, $url, $body)->assertUnauthorized();
            // A request with no session at all.
            $this->defaultCookies = [];
            $this->unencryptedCookies = [];
            auth()->forgetGuards();
            $this->json($method, $url, $body)->assertUnauthorized();
            // The admin's session with a wrong or missing CSRF token.
            $this->signInPortal($admin);
            $this->withHeader('X-XSRF-TOKEN', 'invalid')->json($method, $url, $body)
                ->assertStatus(419)->assertJsonPath('code', 'csrf_mismatch');
            $this->withoutHeader('X-XSRF-TOKEN')->json($method, $url, $body)->assertStatus(419);

            $this->signInPortal($admin);
            $this->getJson("/api/admin/users/{$customer->id}")->assertOk()
                ->assertJsonPath('data.user.role', 'customers')
                ->assertJsonPath('data.user.status', 'active');
            $this->signInPortal($customer);
            $this->assertLoginRefused($customer, 'new-password-1');
        }
    }

    private int $refusedDevice = 0;

    /**
     * A login with $password, from its own device so the login throttle stays out of the way, is refused.
     * It leaves no session behind: the next request signs in again.
     */
    private function assertLoginRefused(User $user, string $password): void
    {
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.'.(++$this->refusedDevice)]);
        auth()->forgetGuards();
        $scope = $user->type === 'customers' ? 'customers' : 'staff';
        $cookie = $scope === 'customers' ? 'damascene_customer_session' : 'damascene_staff_session';
        $csrf = $scope === 'customers' ? 'XSRF-CUSTOMER' : 'XSRF-STAFF';
        $bootstrap = $this->withHeader('Origin', 'http://localhost')->withCredentials()
            ->get('/sanctum/'.$scope.'/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie($cookie, $bootstrap->getCookie($cookie, false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie($csrf, false)->getValue());

        $this->postJson('/api/'.$scope.'/login', ['email' => $user->email, 'password' => $password])
            ->assertStatus(401);
    }
}

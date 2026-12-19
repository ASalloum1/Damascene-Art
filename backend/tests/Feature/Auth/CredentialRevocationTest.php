<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\customers\CustomerPortalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class CredentialRevocationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_customer_password_change_revokes_only_that_users_credentials(): void
    {
        $user = User::factory()->create(['password' => 'password123', 'remember_token' => 'old']);
        $other = User::factory()->create();
        $user->createToken('scanner', ['pos:scan']);
        $otherToken = $other->createToken('other');
        foreach ([$user, $other] as $owner) {
            DB::table('sessions')->insert([
                'id' => 'session-'.$owner->id, 'user_id' => $owner->id,
                'payload' => '', 'last_activity' => time(),
            ]);
        }

        app(CustomerPortalService::class)->updatePassword($user, 'password123', 'newpassword123');

        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
        $this->assertDatabaseHas('sessions', ['user_id' => $other->id]);
        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertDatabaseHas('personal_access_tokens', ['id' => $otherToken->accessToken->id]);
        $this->assertSame(2, $user->fresh()->session_version);
        $this->assertNull($user->fresh()->remember_token);
    }

    public function test_admin_reset_revokes_credentials(): void
    {
        $user = User::factory()->create();
        $user->createToken('scanner', ['pos:scan']);
        app(BackofficeService::class)->resetUserPassword($user->id, 'newpassword123');
        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_id' => $user->id]);
        $this->assertSame(2, $user->fresh()->session_version);
    }

    public function test_wrong_current_password_does_not_revoke_credentials(): void
    {
        $user = User::factory()->create(['password' => 'password123']);
        $token = $user->createToken('device');
        try {
            app(CustomerPortalService::class)->updatePassword($user, 'wrong', 'newpassword123');
            $this->fail('The incorrect password was accepted.');
        } catch (HttpException $exception) {
            $this->assertSame(422, $exception->getStatusCode());
        }
        $this->assertDatabaseHas('personal_access_tokens', ['id' => $token->accessToken->id]);
        $this->assertSame(1, $user->fresh()->session_version);
    }

    public function test_disabling_or_changing_role_revokes_credentials_but_a_profile_edit_does_not(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'status' => 'active']);
        $token = $user->createToken('scanner', ['pos:scan']);
        $service = app(BackofficeService::class);
        $service->updateUser($user->id, ['first_name' => 'Changed']);
        $this->assertDatabaseHas('personal_access_tokens', ['id' => $token->accessToken->id]);
        $this->assertSame(1, $user->fresh()->session_version);

        $service->updateUserStatus($user->id, 'disabled');
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $token->accessToken->id]);
        $this->assertSame(2, $user->fresh()->session_version);

        $service->updateUserStatus($user->id, 'active');
        $token = $user->createToken('scanner', ['pos:scan']);
        $service->updateUser($user->id, ['role' => 'admin']);
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $token->accessToken->id]);
        $this->assertSame(3, $user->fresh()->session_version);
    }

    public function test_disabled_account_cannot_use_an_existing_credential(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'status' => 'disabled']);
        $token = $user->createToken('old')->plainTextToken;

        $this->withToken($token)->getJson('/api/customers/account')->assertUnauthorized();
    }

    public function test_unrecognized_account_status_is_not_treated_as_active(): void
    {
        $user = User::factory()->create(['type' => 'customers', 'status' => 'unrecognized']);
        $this->withToken($user->createToken('old')->plainTextToken)
            ->getJson('/api/customers/account')->assertUnauthorized();
    }

    /**
     * #333, ADR 0014: an admin's disable, role change or password reset ends the sessions the target
     * already had. Another account's session stays, and enabling the account again revives nothing.
     */
    public function test_an_admin_disable_role_change_or_reset_ends_only_the_targets_existing_session(): void
    {
        $admin = $this->createAdmin();
        $actions = [
            'disable' => fn (User $target) => $this->postJson("/api/admin/users/{$target->id}/status", ['status' => 'disabled']),
            'role change' => fn (User $target) => $this->putJson("/api/admin/users/{$target->id}", ['role' => 'store-manager']),
            'reset' => fn (User $target) => $this->postJson("/api/admin/users/{$target->id}/reset-password", [
                'password' => 'new-password-1', 'password_confirmation' => 'new-password-1',
            ]),
        ];

        foreach ($actions as $name => $act) {
            $slug = str_replace(' ', '-', $name);
            $target = $this->createAdmin("target-{$slug}@example.com");
            [$bystander] = $this->createStoreManagerWithStore("bystander-{$slug}@example.com", "Branch {$slug}");
            $targetSession = $this->keptSession($target);
            $bystanderSession = $this->keptSession($bystander);
            // The kept cookies work before the admin acts.
            $this->assertSessionWorks($targetSession, true, "{$name}: target before");
            $this->assertSessionWorks($bystanderSession, true, "{$name}: bystander before");

            $this->signInPortal($admin);
            $act($target)->assertOk();

            $this->assertSessionWorks($targetSession, false, "{$name}: target after");
            $this->assertSessionWorks($bystanderSession, true, "{$name}: bystander after");

            if ($name === 'disable') {
                $this->signInPortal($admin);
                $this->postJson("/api/admin/users/{$target->id}/status", ['status' => 'active'])->assertOk();
                $this->assertSessionWorks($targetSession, false, 'disable: target after enabling again');
                // The account itself works again through a new sign-in.
                $this->assertSessionWorks($this->keptSession($target), true, 'disable: target signs in again');
            }
        }
    }

    /**
     * @return array{0: array<string, string>, 1: string}
     */
    private function keptSession(User $user): array
    {
        $this->signInPortal($user);

        return [$this->unencryptedCookies, $this->defaultHeaders['X-XSRF-TOKEN']];
    }

    /**
     * @param  array{0: array<string, string>, 1: string}  $session
     */
    private function assertSessionWorks(array $session, bool $works, string $case): void
    {
        [$cookies, $xsrf] = $session;
        $this->defaultCookies = [];
        $this->unencryptedCookies = $cookies;
        $this->withHeader('X-XSRF-TOKEN', $xsrf);
        auth()->forgetGuards();

        $this->assertSame($works ? 200 : 401, $this->getJson('/api/staff/me')->status(), "{$case}: GET /api/staff/me");
        auth()->forgetGuards();
        $this->assertSame(
            $works ? 200 : 401,
            $this->getJson('/api/staff/internal-conversations/contacts')->status(),
            "{$case}: GET /api/staff/internal-conversations/contacts",
        );
    }
}

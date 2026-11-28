<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\customers\CustomerPortalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class CredentialRevocationTest extends TestCase
{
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
}

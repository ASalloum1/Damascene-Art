<?php

namespace Tests\Feature\Auth;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DeviceTokenIsolationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_legacy_login_route_is_unregistered_and_does_not_issue_a_token(): void
    {
        [$user] = $this->createCustomer();

        $this->postJson('/api/login', [
            'email' => $user->email,
            'password' => 'password123',
        ])->assertNotFound();

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_legacy_authenticated_scene_aliases_are_unregistered(): void
    {
        $this->getJson('/api/scene/themes')->assertNotFound();
        $this->postJson('/api/scene/customer-edit')->assertNotFound();
    }

    public function test_active_legacy_and_scanner_tokens_are_forbidden_on_portal_routes_without_revocation(): void
    {
        [$user] = $this->createCustomer();
        $tokens = [
            $user->createToken('legacy-wildcard')->plainTextToken,
            $user->createToken('legacy-actor', ['customers'])->plainTextToken,
            $user->createToken('paired-scanner', ['pos:scan'])->plainTextToken,
        ];
        $tokenIds = $user->tokens()->pluck('id')->all();

        foreach ($tokens as $token) {
            auth()->forgetGuards();
            $this->withToken($token)->getJson('/api/customers/account')->assertForbidden();
        }

        foreach ($tokenIds as $id) {
            $this->assertDatabaseHas('personal_access_tokens', ['id' => $id]);
        }
    }

    public function test_expired_revoked_unknown_and_disabled_owner_tokens_are_unauthenticated(): void
    {
        [$customer] = $this->createCustomer();
        $expired = $customer->createToken('expired');
        $expired->accessToken->forceFill(['expires_at' => now()->subSecond()])->save();

        $revoked = $customer->createToken('revoked');
        $revoked->accessToken->delete();

        $disabled = $this->createCustomer('disabled@example.com')[0];
        $disabled->forceFill(['status' => 'disabled'])->save();
        $disabledToken = $disabled->createToken('disabled-owner')->plainTextToken;

        foreach ([$expired->plainTextToken, $revoked->plainTextToken, 'unknown-token-value', $disabledToken] as $token) {
            auth()->forgetGuards();
            $this->withToken($token)->getJson('/api/customers/account')->assertUnauthorized();
        }
    }

    public function test_cookie_and_bearer_credentials_are_rejected_as_ambiguous(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        $this->withToken($user->createToken('valid-legacy')->plainTextToken)
            ->getJson('/api/customers/account')
            ->assertForbidden();

        $this->withToken('unknown-token-value')
            ->getJson('/api/customers/account')
            ->assertForbidden();
    }
}

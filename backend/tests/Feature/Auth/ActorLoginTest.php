<?php

namespace Tests\Feature\Auth;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ActorLoginTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_customer_session_login_preserves_existing_device_tokens(): void
    {
        [$user] = $this->createCustomer();
        $deviceToken = $user->createToken('paired scanner', ['pos:scan']);

        $this->signInPortal($user)
            ->getJson('/api/customers/me')
            ->assertOk()
            ->assertJsonPath('data.user.id', $user->id);

        $this->assertDatabaseHas('personal_access_tokens', ['id' => $deviceToken->accessToken->id]);
        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_store_manager_can_log_in_with_a_staff_cookie_and_access_their_profile(): void
    {
        [$user] = $this->createStoreManagerWithStore();

        $this->signInPortal($user)
            ->getJson('/api/store-manager/profile')
            ->assertOk()
            ->assertJsonPath('data.profile.email', $user->email);

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_scanner_tokens_cannot_use_role_compatible_staff_routes(): void
    {
        $admin = $this->createAdmin();
        $this->withToken($admin->createToken('scanner', ['pos:scan'])->plainTextToken)
            ->getJson('/api/admin/dashboard')
            ->assertForbidden();

        auth()->forgetGuards();
        [$manager] = $this->createStoreManagerWithStore();
        $this->withToken($manager->createToken('scanner', ['pos:scan'])->plainTextToken)
            ->getJson('/api/store-manager/dashboard')
            ->assertForbidden();
    }

    public function test_legacy_actor_login_route_is_not_registered(): void
    {
        [$user] = $this->createCustomer();

        $this->postJson('/api/login', [
            'email' => $user->email,
            'password' => 'password123',
        ])->assertNotFound();

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_invalid_customer_credentials_are_rejected_by_the_cookie_login(): void
    {
        [$user] = $this->createCustomer();
        $this->bootstrapCustomerCsrf();

        $this->postJson('/api/customers/login', [
            'email' => $user->email,
            'password' => 'wrong-password',
        ])->assertUnauthorized();
    }
}

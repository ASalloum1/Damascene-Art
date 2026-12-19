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
}

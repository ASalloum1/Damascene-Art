<?php

namespace Tests\Feature\Auth;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PortalLoginThrottleTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_limit_defaults_to_ten_per_minute(): void
    {
        $this->assertSame(10, config('auth.portal_login_per_minute'));
    }

    public function test_login_limit_follows_the_configured_value(): void
    {
        config(['auth.portal_login_per_minute' => 2]);
        $this->bootstrapCustomerCsrf();
        $credentials = ['email' => 'nobody@example.com', 'password' => 'wrong-password'];

        $this->postJson('/api/customers/login', $credentials)->assertUnauthorized()->assertHeader('X-RateLimit-Limit', '2');
        $this->postJson('/api/customers/login', $credentials)->assertUnauthorized();
        $this->postJson('/api/customers/login', $credentials)->assertStatus(429);
    }
}

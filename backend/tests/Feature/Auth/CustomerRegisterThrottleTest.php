<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

// #243 (Q52): the `customer-register` limiter caps attempts per IP, failed ones included. Each
// costs a password hash and can send an email, whoever the address belongs to (#383).
class CustomerRegisterThrottleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        User::query()->create([
            'first_name' => 'Known', 'last_name' => 'Customer', 'phone' => '0999000001',
            'email' => 'known@example.com', 'password' => 'password123',
            'address' => 'Damascus', 'type' => 'customers', 'status' => 'active',
        ]);
        $this->bootstrapCustomerCsrf();
    }

    public function test_register_limits_default_to_ten_a_minute_and_sixty_an_hour(): void
    {
        $this->assertSame(10, config('auth.customer_register_per_minute'));
        $this->assertSame(60, config('auth.customer_register_per_hour'));
    }

    public function test_attempts_past_the_minute_limit_answer_429(): void
    {
        config(['auth.customer_register_per_minute' => 2]);

        $this->registerKnown()->assertStatus(202);
        $this->registerKnown()->assertStatus(202);
        $this->registerKnown()
            ->assertStatus(429)
            ->assertHeader('Retry-After')
            ->assertExactJson(['error_code' => 'rate_limited', 'message' => 'Too many registration attempts. Try again later.']);
    }

    public function test_attempts_past_the_hour_limit_answer_429(): void
    {
        config(['auth.customer_register_per_minute' => 100, 'auth.customer_register_per_hour' => 2]);

        $this->registerKnown()->assertStatus(202);
        $this->registerKnown()->assertStatus(202);
        $this->registerKnown()->assertStatus(429)->assertJsonPath('error_code', 'rate_limited');
    }

    public function test_the_limit_counts_each_ip_on_its_own(): void
    {
        config(['auth.customer_register_per_minute' => 1]);

        $this->registerKnown()->assertStatus(202);
        $this->registerKnown()->assertStatus(429);
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2']);
        $this->registerKnown()->assertStatus(202);
    }

    private function registerKnown(): TestResponse
    {
        return $this->postJson('/api/customers/register', [
            'name' => 'Huda Haddad', 'phone' => '0999000243', 'email' => 'known@example.com',
            'password' => 'password123', 'password_confirmation' => 'password123', 'address' => 'Damascus',
        ]);
    }
}

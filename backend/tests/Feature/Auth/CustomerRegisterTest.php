<?php

namespace Tests\Feature\Auth;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CustomerRegisterTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->bootstrapCustomerCsrf();
    }

    public function test_customer_can_register_successfully(): void
    {
        $response = $this->postJson('/api/customers/register', [
            'name' => 'Test Customer',
            'phone' => '0999999999',
            'email' => 'customer@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'address' => 'Damascus',
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Customer registered successfully.',
            ]);

        $this->assertDatabaseHas('users', [
            'first_name' => 'Test',
            'last_name' => 'Customer',
            'phone' => '0999999999',
            'email' => 'customer@example.com',
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $this->assertDatabaseCount('customers', 1);
    }

    public function test_customer_registration_returns_validation_errors(): void
    {
        $response = $this->postJson('/api/customers/register', [
            'name' => '',
            'phone' => '',
            'email' => 'invalid-email',
            'password' => 'short',
            'password_confirmation' => 'different',
            'address' => '',
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonStructure([
                'message',
                'errors' => ['first_name', 'last_name', 'phone', 'email', 'password', 'address'],
            ]);
    }

    public function test_customer_registration_still_requires_csrf_when_legacy_bypass_is_disabled(): void
    {
        config(['portal-auth.customer_enabled' => false]);
        $this->withoutHeader('X-XSRF-TOKEN');
        $this->postJson('/api/customers/register', [
            'name' => 'Legacy Customer', 'phone' => '0999999999', 'email' => 'legacy@example.com',
            'password' => 'password123', 'password_confirmation' => 'password123', 'address' => 'Damascus',
        ])->assertStatus(419);

        $this->assertDatabaseMissing('users', ['email' => 'legacy@example.com']);
    }

    // #243 (16.4): each refused field carries one rule code, so the page tells a taken,
    // a too long and an invalid email apart without reading the English text.
    public function test_a_taken_email_answers_the_taken_code(): void
    {
        $this->postJson('/api/customers/register', $this->registration('customer@example.com'))->assertCreated();

        $this->postJson('/api/customers/register', $this->registration('customer@example.com'))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonPath('error_codes', ['email' => 'taken']);
    }

    public function test_an_email_over_the_length_rule_answers_too_long_even_when_also_malformed(): void
    {
        $long = str_repeat('a', 250).'@example.com';

        $this->postJson('/api/customers/register', $this->registration($long))
            ->assertStatus(422)->assertJsonPath('error_codes', ['email' => 'too_long']);
        $this->postJson('/api/customers/register', $this->registration('a..'.$long))
            ->assertStatus(422)->assertJsonPath('error_codes', ['email' => 'too_long']);
    }

    public function test_a_malformed_email_answers_invalid_and_other_fields_carry_their_own_codes(): void
    {
        $this->postJson('/api/customers/register', [...$this->registration('a..b@example.com'), 'password' => 'short', 'password_confirmation' => 'short', 'address' => ''])
            ->assertStatus(422)
            ->assertJsonPath('error_codes', ['email' => 'invalid', 'password' => 'too_short', 'address' => 'required']);
    }

    /**
     * @return array<string, string>
     */
    private function registration(string $email): array
    {
        return [
            'name' => 'Test Customer', 'phone' => '0999999999', 'email' => $email,
            'password' => 'password123', 'password_confirmation' => 'password123', 'address' => 'Damascus',
        ];
    }
}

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
}

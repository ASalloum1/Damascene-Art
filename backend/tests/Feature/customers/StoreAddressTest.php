<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StoreAddressTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_create_new_address_from_bearer_token(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        [$otherCustomerUser, $otherCustomer] = $this->createCustomer('other@example.com');
        unset($otherCustomerUser);

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/addresses', [
            'customer_id' => $otherCustomer->id,
            'country' => 'Syria',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => '12345',
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Address created successfully.',
            ])
            ->assertJsonFragment([
                'customer_id' => $customer->id,
                'country' => 'Syria',
                'street' => 'Al Hamra Street',
                'city' => 'Damascus',
                'zip_code' => '12345',
            ]);

        $this->assertDatabaseHas('addresses', [
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => '12345',
        ]);

        $this->assertDatabaseMissing('addresses', [
            'customer_id' => $otherCustomer->id,
            'street' => 'Al Hamra Street',
        ]);
    }

    public function test_customer_can_create_address_with_zip_code_alias(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/addresses', [
            'country' => 'Syria',
            'street' => 'Abu Rummaneh',
            'city' => 'Damascus',
            'zipCode' => '54321',
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'customer_id' => $customer->id,
                'zip_code' => '54321',
            ]);
    }

    public function test_store_address_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/customers/addresses', [
            'country' => 'Syria',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => '12345',
        ]);

        $response->assertStatus(401);
    }

    public function test_store_address_returns_validation_errors(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/addresses', [
            'country' => '',
            'street' => '',
            'city' => '',
            'zip_code' => '',
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['country', 'street', 'city', 'zip_code']);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $email): array
    {
        $user = User::create([
            'first_name' => 'Address',
            'last_name' => 'Customer',
            'phone' => fake()->numerify('0999######'),
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $customer = Customer::create([
            'user_id' => $user->id,
        ]);

        return [$user, $customer];
    }
}

<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DeleteAddressTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_delete_his_address_by_id(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');

        $address = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => '12345',
        ]);

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/addresses/delete', [
            'address_id' => $address->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Address deleted successfully.',
            ])
            ->assertJsonFragment([
                'id' => $address->id,
                'customer_id' => $customer->id,
                'street' => 'Al Hamra Street',
            ]);

        $this->assertDatabaseMissing('addresses', [
            'id' => $address->id,
        ]);
    }

    public function test_customer_can_delete_address_using_id_alias(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');

        $address = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Abu Rummaneh',
            'city' => 'Damascus',
            'zip_code' => '54321',
        ]);

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/addresses/delete', [
            'id' => $address->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'id' => $address->id,
                'customer_id' => $customer->id,
            ]);
    }

    public function test_customer_cannot_delete_other_customer_address(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');
        [, $otherCustomer] = $this->createCustomer('other@example.com');

        $address = Address::query()->create([
            'customer_id' => $otherCustomer->id,
            'country' => 'Syria',
            'street' => 'Hidden Street',
            'city' => 'Aleppo',
            'zip_code' => '99999',
        ]);

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/addresses/delete', [
            'address_id' => $address->id,
        ]);

        $response
            ->assertStatus(404)
            ->assertJson([
                'message' => 'Address not found for your account.',
            ]);

        $this->assertDatabaseHas('addresses', [
            'id' => $address->id,
        ]);
    }

    public function test_delete_address_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/customers/addresses/delete', [
            'address_id' => 1,
        ]);

        $response->assertStatus(401);
    }

    public function test_delete_address_returns_validation_errors_for_invalid_address(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/addresses/delete', [
            'address_id' => 999,
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['address_id']);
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

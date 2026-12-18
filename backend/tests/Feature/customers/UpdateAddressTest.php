<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UpdateAddressTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_updates_their_own_address(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $address = $this->createAddress($customer, 'Bab Touma Street');

        $this->signInPortal($customerUser);

        $response = $this->putJson("/api/customers/addresses/{$address->id}", [
            'country' => 'Syria',
            'city' => 'Aleppo',
            'street' => 'Baron Street',
            'zip_code' => '20022',
        ]);

        $response
            ->assertOk()
            ->assertJsonPath('message', 'Address updated successfully.')
            ->assertJsonPath('data.address.id', $address->id)
            ->assertJsonPath('data.address.city', 'Aleppo')
            ->assertJsonPath('data.address.street', 'Baron Street')
            ->assertJsonPath('data.address.zip_code', '20022');

        $this->assertDatabaseHas('addresses', [
            'id' => $address->id,
            'customer_id' => $customer->id,
            'city' => 'Aleppo',
            'street' => 'Baron Street',
            'zip_code' => '20022',
        ]);
    }

    public function test_customer_cannot_update_another_customers_address(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');
        [, $otherCustomer] = $this->createCustomer('other@example.com');
        $address = $this->createAddress($otherCustomer, 'Hidden Street');

        $this->signInPortal($customerUser);

        $this->putJson("/api/customers/addresses/{$address->id}", [
            'country' => 'Syria',
            'city' => 'Homs',
            'street' => 'Taken Street',
            'zip_code' => '30033',
        ])
            ->assertNotFound()
            ->assertJson(['message' => 'Address not found for your account.']);

        $this->assertDatabaseHas('addresses', [
            'id' => $address->id,
            'customer_id' => $otherCustomer->id,
            'street' => 'Hidden Street',
            'city' => 'Damascus',
        ]);
    }

    public function test_update_rejects_empty_fields_and_keeps_the_address(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $address = $this->createAddress($customer, 'Bab Touma Street');

        $this->signInPortal($customerUser);

        $this->putJson("/api/customers/addresses/{$address->id}", [
            'country' => 'Syria',
            'city' => '',
            'street' => str_repeat('x', 256),
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['city', 'street', 'zip_code']);

        $this->assertDatabaseHas('addresses', [
            'id' => $address->id,
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
        ]);
    }

    public function test_update_of_a_missing_address_is_not_found(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->signInPortal($customerUser);

        $this->putJson('/api/customers/addresses/999999', [
            'country' => 'Syria',
            'city' => 'Homs',
            'street' => 'Nowhere Street',
            'zip_code' => '30033',
        ])->assertNotFound();
    }

    public function test_update_requires_a_signed_in_customer(): void
    {
        [, $customer] = $this->createCustomer('customer@example.com');
        $address = $this->createAddress($customer, 'Bab Touma Street');

        $this->putJson("/api/customers/addresses/{$address->id}", [
            'country' => 'Syria',
            'city' => 'Homs',
            'street' => 'Taken Street',
            'zip_code' => '30033',
        ])->assertUnauthorized();

        $this->assertDatabaseHas('addresses', ['id' => $address->id, 'street' => 'Bab Touma Street']);
    }

    private function createAddress(Customer $customer, string $street): Address
    {
        return Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => $street,
            'city' => 'Damascus',
            'zip_code' => '10011',
        ]);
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

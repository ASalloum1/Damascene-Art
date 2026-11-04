<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ShowAddressesTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_his_addresses(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        [, $otherCustomer] = $this->createCustomer('other@example.com');

        $firstAddress = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => '12345',
        ]);

        $latestAddress = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Abu Rummaneh',
            'city' => 'Damascus',
            'zip_code' => '54321',
        ]);

        Address::query()->create([
            'customer_id' => $otherCustomer->id,
            'country' => 'Syria',
            'street' => 'Hidden Street',
            'city' => 'Aleppo',
            'zip_code' => '99999',
        ]);

        Sanctum::actingAs($customerUser);

        $response = $this->getJson('/api/customers/addresses');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Addresses retrieved successfully.',
            ])
            ->assertJsonStructure([
                'message',
                'data' => [
                    'addresses' => [
                        [
                            'id',
                            'customer_id',
                            'country',
                            'street',
                            'city',
                            'zip_code',
                            'created_at',
                            'updated_at',
                        ],
                    ],
                ],
            ]);

        $this->assertCount(2, $response->json('data.addresses'));
        $this->assertSame($latestAddress->id, $response->json('data.addresses.0.id'));
        $this->assertSame($firstAddress->id, $response->json('data.addresses.1.id'));
        $this->assertNotContains($otherCustomer->id, array_column($response->json('data.addresses'), 'customer_id'));
    }

    public function test_customer_gets_empty_addresses_when_he_has_no_saved_address(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        Sanctum::actingAs($customerUser);

        $response = $this->getJson('/api/customers/addresses');

        $response
            ->assertOk()
            ->assertJson([
                'message' => 'Addresses retrieved successfully.',
                'data' => [
                    'addresses' => [],
                ],
            ]);
    }

    public function test_show_addresses_route_requires_authentication(): void
    {
        $response = $this->getJson('/api/customers/addresses');

        $response->assertStatus(401);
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

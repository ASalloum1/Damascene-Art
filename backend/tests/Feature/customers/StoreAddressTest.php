<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class StoreAddressTest extends TestCase
{
    use RefreshDatabase;

    public function test_new_addresses_require_a_listed_country_code_in_both_languages(): void
    {
        [$user] = $this->createCustomer('customer@example.com');
        $this->signInPortal($user);
        $address = ['street' => 'Main Road', 'city' => 'Berlin', 'zip_code' => '10115'];

        foreach (['Syria', 'ZZ', 'de', 'سوريا', 'IL'] as $country) {
            $this->postJson('/api/customers/addresses', ['country' => $country] + $address, ['Accept-Language' => 'ar'])
                ->assertUnprocessable()->assertJsonPath('errors.country.0', 'اختر بلداً من القائمة.');
        }
        $this->postJson('/api/customers/addresses', ['country' => 'XX'] + $address, ['Accept-Language' => 'en'])
            ->assertUnprocessable()->assertJsonPath('errors.country.0', 'Choose a country from the list.');
        $this->postJson('/api/customers/addresses', ['country' => 'DE'] + $address)
            ->assertCreated()->assertJsonPath('data.address.country', 'DE');
    }

    public function test_customer_can_create_new_address_from_a_session(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        [$otherCustomerUser, $otherCustomer] = $this->createCustomer('other@example.com');
        unset($otherCustomerUser);

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/addresses', [
            'customer_id' => $otherCustomer->id,
            'country' => 'SY',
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
                'country' => 'SY',
                'street' => 'Al Hamra Street',
                'city' => 'Damascus',
                'zip_code' => null,
            ]);

        // Syria has no postal codes, so the one that was sent is not kept (ADR 0050).
        $this->assertDatabaseHas('addresses', [
            'customer_id' => $customer->id,
            'country' => 'SY',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => null,
        ]);

        $this->assertDatabaseMissing('addresses', [
            'customer_id' => $otherCustomer->id,
            'street' => 'Al Hamra Street',
        ]);
    }

    /** @return iterable<string, array{string, string|null, string|null}> */
    public static function postalCodes(): iterable
    {
        yield 'a country without them' => ['SY', '12345', null];
        yield 'another without them' => ['AE', '00000', null];
        yield 'one single code for the whole place' => ['HK', '999077', null];
        yield 'codes that only the postal union knows' => ['PS', 'P1234567', 'P1234567'];
        yield 'a country with them' => ['DE', '10115', '10115'];
        yield 'left out where there are some' => ['LB', null, null];
    }

    #[DataProvider('postalCodes')]
    public function test_an_address_keeps_a_postal_code_only_where_there_are_some(string $country, ?string $sent, ?string $kept): void
    {
        [$user] = $this->createCustomer('customer@example.com');
        $this->signInPortal($user);
        $address = ['country' => $country, 'street' => 'Main Road', 'city' => 'City', ...($sent === null ? [] : ['zip_code' => $sent])];

        $id = $this->postJson('/api/customers/addresses', $address)->assertCreated()->assertJsonPath('data.address.zip_code', $kept)->json('data.address.id');
        $this->putJson('/api/customers/addresses/'.$id, $address)->assertOk()->assertJsonPath('data.address.zip_code', $kept);
        $this->postJson('/api/customers/addresses', ['zip_code' => str_repeat('1', 256)] + $address)->assertUnprocessable()->assertJsonValidationErrors('zip_code');
    }

    public function test_customer_can_create_address_with_zip_code_alias(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/addresses', [
            'country' => 'DE',
            'street' => 'Sonnenallee',
            'city' => 'Berlin',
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
            'country' => 'SY',
            'street' => 'Al Hamra Street',
            'city' => 'Damascus',
            'zip_code' => '12345',
        ]);

        $response->assertStatus(401);
    }

    public function test_store_address_returns_validation_errors(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->signInPortal($customerUser);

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
            ->assertJsonValidationErrors(['country', 'street', 'city'])
            ->assertJsonMissingValidationErrors('zip_code');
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

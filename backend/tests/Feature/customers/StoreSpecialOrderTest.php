<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreSpecialOrderTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_create_special_order(): void
    {
        [$user, $customer] = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'variants' => 'Blue, Gold',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => 'special-order-1.jpg',
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Special order created successfully.',
            ])
            ->assertJsonFragment([
                'customer_id' => $customer->id,
                'category' => 'Handmade Decor',
                'variants' => 'Blue, Gold',
                'pudget' => 250,
                'description' => 'Custom handcrafted mirror frame',
                'photo' => 'special-order-1.jpg',
            ]);

        $this->assertDatabaseHas('special_orders', [
            'customer_id' => $customer->id,
            'category' => 'Handmade Decor',
            'variants' => 'Blue, Gold',
            'pudget' => 250,
            'description' => 'Custom handcrafted mirror frame',
            'photo' => 'special-order-1.jpg',
        ]);
    }

    public function test_store_special_order_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/customers/special-orders', [
            'category' => 'Handmade Decor',
            'variants' => 'Blue, Gold',
            'budget' => 250,
            'description' => 'Custom handcrafted mirror frame',
        ]);

        $response->assertStatus(401);
    }

    public function test_store_special_order_returns_validation_errors(): void
    {
        [$user] = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/customers/special-orders', [
            'category' => '',
            'variants' => '',
            'budget' => -1,
            'description' => '',
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['category', 'variants', 'pudget', 'description']);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(): array
    {
        $user = User::create([
            'first_name' => 'Special',
            'last_name' => 'Customer',
            'phone' => '0999666555',
            'email' => fake()->unique()->safeEmail(),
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

<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CartRateFeedbackIndexTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_all_cart_rates_and_feedbacks(): void
    {
        $customerUser = User::create([
            'first_name' => 'Customer',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'customer@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $customer = Customer::create([
            'user_id' => $customerUser->id,
        ]);

        Sanctum::actingAs($customerUser);

        Cart::create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'feedback' => 'Great quality.',
            'rate' => 5,
            'note' => 'Fast delivery',
            'secondary_phone' => '0999111111',
            'coupon_name' => 'WELCOME10',
            'total_price_after_coupon' => 100,
        ]);

        Cart::create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'feedback' => 'Nice packaging.',
            'rate' => 4,
            'note' => 'Gift order',
            'secondary_phone' => '0999222222',
            'coupon_name' => 'SPRING15',
            'total_price_after_coupon' => 80,
        ]);

        $otherUser = User::create([
            'first_name' => 'Other',
            'last_name' => 'Customer',
            'phone' => '0999333333',
            'email' => 'other@example.com',
            'password' => 'password123',
            'address' => 'Aleppo',
            'type' => 'customers',
        ]);

        $otherCustomer = Customer::create([
            'user_id' => $otherUser->id,
        ]);

        Cart::create([
            'customer_id' => $otherCustomer->id,
            'status' => 'completed',
            'feedback' => 'Should not be visible.',
            'rate' => 1,
            'note' => 'Private',
            'secondary_phone' => '0999444444',
            'coupon_name' => 'HIDDEN',
            'total_price_after_coupon' => 50,
        ]);

        $response = $this->getJson('/api/customers/carts/rate-feedbacks');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Cart rates and feedback retrieved successfully.',
            ])
            ->assertJsonFragment([
                'customer_name' => 'Customer User',
            ])
            ->assertJsonFragment([
                'customer_name' => 'Other Customer',
            ])
            ->assertJsonFragment([
                'feedback' => 'Should not be visible.',
            ])
            ->assertJsonCount(3, 'data.carts')
            ->assertJsonStructure([
                'message',
                'data' => [
                    'carts' => [
                        ['id', 'customer_id', 'customer_name', 'rate', 'feedback', 'created_at', 'updated_at'],
                    ],
                ],
            ]);
    }

    public function test_cart_rate_feedback_route_requires_authentication(): void
    {
        $response = $this->getJson('/api/customers/carts/rate-feedbacks');

        $response->assertStatus(401);
    }
}

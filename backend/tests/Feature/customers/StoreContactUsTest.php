<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StoreContactUsTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_send_contact_message(): void
    {
        [$user, $customer] = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/customers/contact-us', [
            'subject' => 'Delivery Question',
            'message' => 'When will my order arrive?',
            'description' => 'Need an update for order status.',
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Contact message sent successfully.',
            ])
            ->assertJsonFragment([
                'customer_id' => $customer->id,
                'subject' => 'Delivery Question',
                'message' => 'When will my order arrive?',
                'description' => 'Need an update for order status.',
            ]);

        $this->assertDatabaseHas('contact_us', [
            'customer_id' => $customer->id,
            'subject' => 'Delivery Question',
            'message' => 'When will my order arrive?',
            'description' => 'Need an update for order status.',
        ]);
    }

    public function test_store_contact_us_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/customers/contact-us', [
            'subject' => 'Delivery Question',
            'message' => 'When will my order arrive?',
        ]);

        $response->assertStatus(401);
    }

    public function test_store_contact_us_returns_validation_errors(): void
    {
        [$user] = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/customers/contact-us', [
            'subject' => '',
            'message' => '',
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['subject', 'message']);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(): array
    {
        $user = User::create([
            'first_name' => 'Contact',
            'last_name' => 'Customer',
            'phone' => '0999555444',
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

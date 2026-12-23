<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Invalid input on customer endpoints must come back as 422 with an errors
 * object, not as the generic 500 of the controllers' catch blocks.
 */
class CustomerValidationErrorsTest extends TestCase
{
    use RefreshDatabase;

    /** A free address and one of another account answer the same (CustomerEmailChangeTest). */
    #[DataProvider('malformedEmails')]
    public function test_profile_update_with_a_malformed_email_returns_422_and_saves_nothing(string $email): void
    {
        [$user] = $this->createCustomer('customer@example.com');

        $this->signInPortal($user);

        $this->putJson('/api/customers/profile', [
            'first_name' => 'Huda',
            'last_name' => 'Ali',
            'email' => $email,
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['email'])
            ->assertJsonMissingValidationErrors(['first_name', 'last_name']);
        $this->assertSame('Rama', $user->fresh()->first_name);
        $this->getJson('/api/customers/profile')->assertJsonPath('data.profile.pending_email', null);
    }

    /** @return iterable<string, array{0: string}> */
    public static function malformedEmails(): iterable
    {
        yield 'not an address' => ['not-an-email'];
        yield 'empty' => [''];
        yield 'too long' => [str_repeat('a', 250).'@example.com'];
        // Laravel's email rule lets it through.
        yield 'NUL byte' => ["a\0b@example.com"];
    }

    public function test_password_update_with_short_password_returns_422(): void
    {
        [$user] = $this->createCustomer('customer@example.com');

        $this->signInPortal($user);

        $this->putJson('/api/customers/profile/password', [
            'current_password' => 'password123',
            'password' => 'short',
            'password_confirmation' => 'short',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['password']);
    }

    public function test_checkout_without_first_name_returns_422(): void
    {
        [$user] = $this->createCustomer('customer@example.com');

        $this->signInPortal($user);

        $this->postJson('/api/customers/checkout', [
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['first_name']);
    }

    public function test_checkout_rejects_other_payment_methods_and_legacy_aliases(): void
    {
        [$user] = $this->createCustomer('customer@example.com');
        $this->signInPortal($user);

        foreach (['credit_card', 'paypal', 'bank_transfer', 'cod', 'cash', 'unknown', null] as $method) {
            $this->postJson('/api/customers/checkout', [
                'first_name' => 'Rama',
                'last_name' => 'Ali',
                'phone' => '0999555555',
                'shipping_type' => 'standard',
                'payment_method' => $method,
            ])->assertUnprocessable()->assertJsonValidationErrors(['payment_method']);
        }
    }

    public function test_special_order_other_line_without_description_returns_422(): void
    {
        [$user] = $this->createCustomer('customer@example.com');

        $this->signInPortal($user);

        $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [['product_id' => null, 'quantity' => 1]],
            'budget' => 250,
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['lines.0.description']);
    }

    public function test_register_with_a_short_password_does_not_mention_that_the_email_has_an_account(): void
    {
        $this->createCustomer('taken@example.com');

        $this->bootstrapCustomerCsrf();

        $this->postJson('/api/customers/register', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999000009',
            'email' => 'taken@example.com',
            'password' => 'short',
            'password_confirmation' => 'short',
            'address' => 'Damascus',
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['password'])
            ->assertJsonMissingValidationErrors(['email']);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $email): array
    {
        $user = User::query()->create([
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999000001',
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        $customer = Customer::query()->create([
            'user_id' => $user->id,
        ]);

        return [$user, $customer];
    }
}

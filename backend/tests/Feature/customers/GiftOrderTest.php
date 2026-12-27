<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Cart;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\Concerns\ReadsSentEmails;
use Tests\TestCase;

/** An order names who receives it. The account stays its owner's (#419). */
class GiftOrderTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use ReadsSentEmails;
    use RefreshDatabase;

    private const MOTHER = [
        'first_name' => 'Salma', 'last_name' => 'Haddad', 'phone' => '0944000222',
        'country' => 'SY', 'city' => 'Homs', 'street' => 'Al Hamra Street',
    ];

    public function test_a_gift_for_her_mother_leaves_the_customers_account_as_it_was(): void
    {
        [$user, $cart] = $this->fillCart();
        $account = $user->fresh()->only(['first_name', 'last_name', 'phone', 'address', 'email']);
        $profile = $this->signInPortal($user)->getJson('/api/customers/profile')->assertOk()->json('data.profile');

        $order = $this->orderFor(self::MOTHER, $cart)->assertCreated()
            ->assertJsonPath('data.order.shipping.recipient_name', 'Salma Haddad')
            ->assertJsonPath('data.order.shipping.recipient_phone', '0944000222')
            ->assertJsonPath('data.order.shipping.street', 'Al Hamra Street')
            ->assertJsonPath('data.order.customer.first_name', 'Rama')
            ->json('data.order.id');

        $this->assertSame($account, $user->fresh()->only(array_keys($account)));
        $after = $this->getJson('/api/customers/profile')->assertOk()->json('data.profile');
        $this->assertSame([$profile['first_name'], $profile['last_name'], $profile['phone']], [$after['first_name'], $after['last_name'], $after['phone']]);

        $invoice = $this->emailsTo('customer@example.com')->sole()->getHtmlBody();
        $this->assertStringContainsString('Salma Haddad', $invoice);
        $this->assertStringNotContainsString('Rama Ali', $invoice);

        $this->signInPortal($this->createAdmin())->getJson('/api/admin/orders/'.$order)->assertOk()
            ->assertJsonPath('data.order.customer', 'Rama Ali')
            ->assertJsonPath('data.order.shipping.recipient_name', 'Salma Haddad')
            ->assertJsonPath('data.order.shipping.recipient_phone', '0944000222');
    }

    public function test_an_order_fills_only_what_the_account_lacks(): void
    {
        [$user, $cart] = $this->fillCart();
        $user->forceFill(['last_name' => '', 'phone' => null, 'address' => null])->save();

        $this->signInPortal($user);
        $this->orderFor(['first_name' => 'Another'] + self::MOTHER, $cart)->assertCreated();

        $this->assertSame(
            ['first_name' => 'Rama', 'last_name' => 'Haddad', 'phone' => '0944000222', 'address' => 'Bab Touma Street'],
            $user->fresh()->only(['first_name', 'last_name', 'phone', 'address']),
        );
    }

    /** @return iterable<string, array{array<string, string>, string|null}> the address of the order, and the postal code it keeps */
    public static function postalCodes(): iterable
    {
        yield 'none in Syria' => [['zip_code' => '10011'] + self::MOTHER, null];
        yield 'one in Germany' => [['country' => 'DE', 'city' => 'Berlin', 'zip_code' => '12045'] + self::MOTHER, '12045'];
        yield 'left out, so not the one of a saved address' => [['country' => 'LB', 'city' => 'Beirut'] + self::MOTHER, null];
    }

    /** @param  array<string, string>  $address */
    #[DataProvider('postalCodes')]
    public function test_an_order_keeps_the_postal_code_of_its_own_address(array $address, ?string $kept): void
    {
        [$user, $cart] = $this->fillCart('DE');
        Address::query()->update(['zip_code' => '10115']);
        $this->signInPortal($user);

        $this->orderFor($address, $cart)->assertCreated()->assertJsonPath('data.order.shipping.zip_code', $kept);
    }

    #[TestWith(['DE', '10115'])]
    #[TestWith(['سوريا', null])]
    public function test_an_order_to_a_saved_address_takes_its_postal_code_where_there_are_some(string $country, ?string $kept): void
    {
        [$user, $cart] = $this->fillCart($country);
        Address::query()->update(['zip_code' => '10115']);

        $this->confirmOrder($user, $cart)->assertCreated()->assertJsonPath('data.order.shipping.zip_code', $kept);
    }

    /** @param  array<string, string>  $recipient */
    private function orderFor(array $recipient, Cart $cart): TestResponse
    {
        return $this->postJson('/api/customers/checkout', [
            ...array_diff_key($this->checkoutDetails($cart), ['address_id' => true]),
            ...$recipient,
            'price_review_token' => $this->getJson('/api/customers/cart-summary')->json('data.price_review_token'),
        ]);
    }
}

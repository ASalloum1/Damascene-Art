<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Admin;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\customers\ShippingQuoteService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\TestCase;

class CheckoutQuoteAndSnapshotTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use RefreshDatabase;

    public function test_preview_shipping_keeps_name_based_city_and_country_rates_for_codes(): void
    {
        config(['shipping.destination_rates' => [
            'syria|damascus' => ['standard' => 12.5],
            'syria|*' => ['standard' => 19],
            'ألمانيا|*' => ['standard' => 25],
        ]]);
        $quotes = app(ShippingQuoteService::class);
        $this->assertSame(12.5, $quotes->fee('standard', 'SY', 'Damascus'));
        $this->assertSame(12.5, $quotes->fee('standard', 'Syria', 'Damascus'));
        $this->assertSame(19.0, $quotes->fee('standard', 'SY', 'Homs'));
        $this->assertSame(25.0, $quotes->fee('standard', 'DE', 'Berlin'));
    }

    public function test_checkout_with_a_saved_address_does_not_validate_the_unused_inline_country(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $address = Address::query()->create(['customer_id' => $customer->id, 'country' => 'Syria']);
        $this->signInPortal($customerUser);

        foreach ([null, 'Deutschland'] as $country) {
            $this->postJson('/api/customers/checkout', ['address_id' => $address->id, 'country' => $country])
                ->assertUnprocessable()
                ->assertJsonValidationErrors(['first_name'])
                ->assertJsonMissingValidationErrors(['country']);
        }

        // Without a saved address the inline country is still required and checked.
        foreach ([['address_id' => null], ['address_id' => ''], []] as $none) {
            $this->postJson('/api/customers/checkout', $none)->assertUnprocessable()->assertJsonValidationErrors(['country']);
            $this->postJson('/api/customers/checkout', $none + ['country' => 'Deutschland'])->assertJsonValidationErrors(['country']);
            $this->postJson('/api/customers/checkout', $none + ['country' => 'DE'])->assertJsonMissingValidationErrors(['country']);
        }
    }

    /** The confirmation page asks no money for the courier outside Syria. A saved address can still hold older free text. */
    #[DataProvider('deliveryCountries')]
    public function test_a_confirmed_order_says_whether_it_stays_inside_syria(string $country, bool $inside): void
    {
        Storage::fake('public');
        [$user, $cart] = $this->fillCart($country);

        $this->confirmOrder($user, $cart)->assertCreated()->assertJsonPath('data.order.is_domestic', $inside);
        $this->getJson("/api/customers/orders/{$cart->id}")->assertOk()->assertJsonPath('data.order.is_domestic', $inside);
    }

    /** @return iterable<string, array{0: string, 1: bool}> */
    public static function deliveryCountries(): iterable
    {
        yield 'Syria' => ['SY', true];
        yield 'Syria in older free text' => ['سوريا - دمشق', true];
        yield 'Germany' => ['DE', false];
        yield 'Germany in older free text' => ['Deutschland', false];
    }

    public function test_cart_quote_and_confirmed_order_charge_only_products_and_keep_the_product_snapshot(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        [$storeManagerUser, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Damascus Mosaic Bowl', oldPrice: 150, newPrice: 120, amount: 5);
        $product->forceFill(['name_en' => 'Mosaic Bowl in English'])->save();
        $productDetails = Schema::hasColumn('products', 'details') ? 'Copper and walnut finish' : null;
        if ($productDetails !== null) {
            $product->forceFill(['details' => $productDetails])->save();
        }
        $address = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
        ]);
        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 240,
            'total_price_after_coupon' => 240,
        ]);
        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 240,
        ]);

        config(['shipping.destination_rates' => [
            'syria|damascus' => [
                'standard' => 12.5,
                'express' => 22.0,
            ],
        ]]);
        $this->signInPortal($customerUser);

        $summary = $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.shipping_cost', 0)
            ->assertJsonPath('data.wrapping_cost', 0)
            ->assertJsonPath('data.total', 240);
        $this->postJson('/api/customers/checkout/quote', [
            'address_id' => $address->id,
            'shipping_type' => 'standard',
        ])
            ->assertOk()
            ->assertJsonPath('data.shipping_cost', 0)
            ->assertJsonPath('data.wrapping_cost', 0)
            ->assertJsonPath('data.total', 240);

        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'address_id' => $address->id,
            'country' => 'DE',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $summary->json('data.price_review_token'),
        ])
            ->assertCreated()
            ->assertJsonPath('data.order.shipping.country', 'Syria')
            ->assertJsonPath('data.order.shipping_cost', 0)
            ->assertJsonPath('data.order.wrapping_cost', 0)
            ->assertJsonPath('data.order.total_price', 240)
            ->assertJsonPath('data.order.shipping.shipping_fee', null)
            ->assertJsonPath('data.order.shipping.wrapping_type', null)
            ->assertJsonPath('data.order.product_carts.0.product.name', 'Damascus Mosaic Bowl')
            ->assertJsonPath('data.order.product_carts.0.product.english_name', 'Mosaic Bowl in English')
            ->assertJsonPath('data.order.product_carts.0.product.code', (string) $product->id)
            ->assertJsonPath('data.order.product_carts.0.product.price', 120)
            ->assertJsonPath('data.order.product_carts.0.product.image', 'mosaic-mirror.jpg')
            ->assertJsonPath('data.order.product_carts.0.product.specifications', $productDetails);

        $product->forceFill([
            'name' => 'Renamed Bowl',
            'name_en' => 'Renamed in English',
            'new_price' => 250,
            'image' => 'renamed-bowl.jpg',
        ])->save();

        $this->getJson('/api/customers/orders/'.$cart->id)
            ->assertOk()
            ->assertJsonPath('data.order.product_carts.0.product.name', 'Damascus Mosaic Bowl')
            ->assertJsonPath('data.order.product_carts.0.product.english_name', 'Mosaic Bowl in English')
            ->assertJsonPath('data.order.product_carts.0.product.price', 120)
            ->assertJsonPath('data.order.product_carts.0.product.image', 'mosaic-mirror.jpg')
            ->assertJsonPath('data.order.product_carts.0.product.specifications', $productDetails)
            ->assertJsonPath('data.order.shipping.shipping_fee', null)
            ->assertJsonPath('data.order.shipping_cost', 0)
            ->assertJsonPath('data.order.total_price', 240);

        $this->signInPortal($this->createAdmin());
        $this->getJson('/api/admin/orders/'.$cart->id)->assertOk()
            ->assertJsonPath('data.order.amount', 240)
            ->assertJsonPath('data.order.order_total', 240);

        $this->signInPortal($storeManagerUser);
        $this->getJson('/api/store-manager/orders')
            ->assertOk()
            ->assertJsonCount(0, 'data.orders');

        $allocationId = $this->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonPath('data.tasks.0.order_number', $cart->fresh()->order_number)
            ->assertJsonPath('data.tasks.0.product_name', 'Damascus Mosaic Bowl')
            ->assertJsonPath('data.tasks.0.quantity', 2)
            ->json('data.tasks.0.id');
        $this->postJson("/api/store-manager/order-fulfillment-tasks/$allocationId/handoff")->assertOk();

        $this->signInPortal($this->createOnlineManager());
        $this->getJson('/api/online-manager/orders')
            ->assertOk()
            ->assertJsonPath('data.orders.0.item_total', 240)
            ->assertJsonPath('data.orders.0.items.0.product_name', 'Damascus Mosaic Bowl');
        $path = '/api/online-manager/orders/'.$cart->id;
        $this->getJson($path)
            ->assertOk()
            ->assertJsonPath('data.order.item_total', 240)
            ->assertJsonPath('data.order.shipping_fee', 0)
            ->assertJsonPath('data.order.total', 240);

        // Dispatch must never fill in a missing checkout charge from a tariff.
        $this->postJson("$path/allocations/$allocationId/receive")->assertOk();
        $this->postJson("$path/ship", ['agreed_shipping_price' => '8.25'])->assertOk()
            ->assertJsonPath('data.order.total', 240);
        $this->signInPortal($customerUser);
        $this->getJson('/api/customers/orders/'.$cart->id)->assertOk()
            ->assertJsonPath('data.order.shipping.agreed_shipping_price', 8.25)
            ->assertJsonPath('data.order.shipping.shipping_fee', null)
            ->assertJsonPath('data.order.shipping_cost', 0)
            ->assertJsonPath('data.order.total_price', 240);
    }

    public static function unsupportedOptions(): iterable
    {
        foreach (['checkout/quote', 'checkout'] as $path) {
            foreach (['express', 'سريع', 'economy', 'unknown'] as $type) {
                yield "$path shipping $type" => [$path, 'shipping_type', $type];
            }
            foreach (['gift', 'wooden_box', 'standard', null] as $type) {
                yield "$path wrapping $type" => [$path, 'wrapping_type', $type];
            }
        }
    }

    #[DataProvider('unsupportedOptions')]
    public function test_only_standard_shipping_without_wrapping_is_accepted(string $path, string $field, ?string $value): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $address = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Main Road',
            'city' => 'Unconfigured City',
            'zip_code' => '10011',
        ]);

        $this->signInPortal($customerUser);

        $this->postJson("/api/customers/$path", [
            'address_id' => $address->id,
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'payment_method' => 'cash_on_delivery',
            'shipping_type' => 'standard',
            $field => $value,
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors($field);
    }

    public function test_checkout_snapshot_saves_coupon_adjusted_unit_refund_values_with_stable_cent_rounding(): void
    {
        [$customerUser, $customer] = $this->createCustomer('refund-price-customer@example.com');
        [, , $store] = $this->createStoreManagerWithStore('refund-price-manager@example.com', 'Refund Price Branch');
        $product = $this->createProduct($store, 'Discounted Bowl', oldPrice: 1, newPrice: 1, amount: 2);
        $address = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Main Road',
            'city' => 'Damascus',
            'zip_code' => '10011',
        ]);
        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => 'ROUND99',
            'total_price_before_coupon' => 2,
            'total_price_after_coupon' => 2,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 2,
        ]);
        $adminUser = $this->createAdmin('refund-price-admin@example.com');
        $admin = Admin::query()->where('user_id', $adminUser->id)->firstOrFail();
        Coupon::query()->create([
            'admin_id' => $admin->id,
            'name' => 'One Lira Off',
            'code' => 'ROUND99',
            'type' => 'fixed',
            'value' => 0.99,
            'is_active' => true,
        ]);

        config(['shipping.destination_rates' => ['syria|damascus' => ['standard' => 0]]]);
        $this->signInPortal($customerUser);
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();

        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'address_id' => $address->id,
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $summary->json('data.price_review_token'),
        ])->assertCreated();

        $this->assertSame(['0.51', '0.50'], $line->fresh()->product_snapshot['refundable_unit_prices']);
        $this->assertSame(1.01, (float) $cart->fresh()->total_price_after_coupon);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

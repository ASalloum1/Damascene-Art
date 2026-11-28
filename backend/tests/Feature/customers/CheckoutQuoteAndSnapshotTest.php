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
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class CheckoutQuoteAndSnapshotTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_destination_quote_is_persisted_and_order_lines_keep_the_confirmed_product_snapshot(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        [$storeManagerUser, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Damascus Mosaic Bowl', oldPrice: 150, newPrice: 120, amount: 5);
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
        $this->authenticateWithToken($customerUser);

        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->postJson('/api/customers/checkout/quote', [
            'address_id' => $address->id,
            'shipping_type' => 'standard',
        ])
            ->assertOk()
            ->assertJsonPath('data.shipping_cost', 12.5)
            ->assertJsonPath('data.total', 252.5);

        $this->postJson('/api/customers/checkout/quote', [
            'address_id' => $address->id,
            'shipping_type' => 'express',
        ])
            ->assertOk()
            ->assertJsonPath('data.shipping_cost', 22)
            ->assertJsonPath('data.total', 262);

        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'address_id' => $address->id,
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $summary->json('data.price_review_token'),
        ])
            ->assertCreated()
            ->assertJsonPath('data.order.shipping_cost', 12.5)
            ->assertJsonPath('data.order.total_price', 252.5)
            ->assertJsonPath('data.order.shipping.shipping_fee', 12.5)
            ->assertJsonPath('data.order.product_carts.0.product.name', 'Damascus Mosaic Bowl')
            ->assertJsonPath('data.order.product_carts.0.product.code', (string) $product->id)
            ->assertJsonPath('data.order.product_carts.0.product.price', 120)
            ->assertJsonPath('data.order.product_carts.0.product.image', 'mosaic-mirror.jpg')
            ->assertJsonPath('data.order.product_carts.0.product.specifications', $productDetails);

        $this->assertDatabaseHas('shippings', [
            'cart_id' => $cart->id,
            'shipping_fee' => 12.5,
        ]);

        $product->forceFill([
            'name' => 'Renamed Bowl',
            'new_price' => 250,
            'image' => 'renamed-bowl.jpg',
        ])->save();

        $this->getJson('/api/customers/orders/'.$cart->id)
            ->assertOk()
            ->assertJsonPath('data.order.product_carts.0.product.name', 'Damascus Mosaic Bowl')
            ->assertJsonPath('data.order.product_carts.0.product.price', 120)
            ->assertJsonPath('data.order.product_carts.0.product.image', 'mosaic-mirror.jpg')
            ->assertJsonPath('data.order.product_carts.0.product.specifications', $productDetails)
            ->assertJsonPath('data.order.shipping_cost', 12.5)
            ->assertJsonPath('data.order.total_price', 252.5);

        $this->authenticateWithToken($storeManagerUser);
        $this->getJson('/api/store-manager/orders')
            ->assertOk()
            ->assertJsonCount(0, 'data.orders');

        $this->getJson('/api/store-manager/order-fulfillment-tasks')
            ->assertOk()
            ->assertJsonPath('data.tasks.0.order_number', $cart->fresh()->order_number)
            ->assertJsonPath('data.tasks.0.product_name', 'Damascus Mosaic Bowl')
            ->assertJsonPath('data.tasks.0.quantity', 2);

        $this->authenticateWithToken($this->createOnlineManager());
        $this->getJson('/api/online-manager/orders')
            ->assertOk()
            ->assertJsonPath('data.orders.0.item_total', 240)
            ->assertJsonPath('data.orders.0.shipping_fee', 12.5)
            ->assertJsonPath('data.orders.0.total', 252.5)
            ->assertJsonPath('data.orders.0.items.0.product_name', 'Damascus Mosaic Bowl');
    }

    public function test_unmatched_destination_uses_the_existing_server_default_rate(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $address = Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Main Road',
            'city' => 'Unconfigured City',
            'zip_code' => '10011',
        ]);

        config(['shipping.destination_rates' => []]);
        $this->authenticateWithToken($customerUser);

        $this->postJson('/api/customers/checkout/quote', [
            'address_id' => $address->id,
            'shipping_type' => 'express',
        ])
            ->assertOk()
            ->assertJsonPath('data.shipping_cost', 65)
            ->assertJsonPath('data.total', 65);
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
        $this->authenticateWithToken($customerUser);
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

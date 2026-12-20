<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Admin;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CustomerPortalTest extends TestCase
{
    use RefreshDatabase;

    public function test_inline_checkout_rejects_missing_or_unlisted_country_before_placing_an_order(): void
    {
        [$user] = $this->createCustomer('customer@example.com');
        $this->signInPortal($user);
        $payload = [
            'first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555',
            'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
        ];

        foreach (['Syria', 'ZZ', 'sy', null] as $country) {
            $this->postJson('/api/customers/checkout', ['country' => $country] + $payload, ['Accept-Language' => 'ar'])
                ->assertUnprocessable()->assertJsonPath('errors.country.0', 'اختر بلداً من القائمة.');
        }
        $this->postJson('/api/customers/checkout', $payload, ['Accept-Language' => 'en'])
            ->assertUnprocessable()->assertJsonPath('errors.country.0', 'Choose a country from the list.');
    }

    public function test_customer_can_retrieve_account_summary_and_checkout_an_order(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $product = $this->createProduct('Mosaic Mirror', 120, 6);

        Address::query()->create([
            'customer_id' => $customer->id,
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
        ]);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => 'CHECKOUT10',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 110,
        ]);

        $adminUser = User::query()->create([
            'first_name' => 'Main',
            'last_name' => 'Admin',
            'phone' => '0999000003',
            'email' => 'admin@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'admin',
            'status' => 'active',
        ]);
        $admin = Admin::query()->create([
            'user_id' => $adminUser->id,
        ]);

        Coupon::query()->create([
            'admin_id' => $admin->id,
            'name' => 'Checkout Discount',
            'code' => 'CHECKOUT10',
            'type' => 'fixed',
            'value' => 10,
            'is_active' => true,
        ]);

        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 120,
            'product_id' => $product->id,
        ]);

        $this->signInPortal($customerUser);

        $accountResponse = $this->getJson('/api/customers/account');

        $accountResponse
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Account summary retrieved successfully.',
            ])
            ->assertJsonPath('data.stats.orders_count', 0)
            ->assertJsonPath('data.stats.addresses_count', 1);

        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.payment_method', 'cash_on_delivery')
            ->assertJsonPath('data.payment_method_label', 'الدفع عند الاستلام')
            ->assertJsonPath('data.payment_method_label_en', 'Cash on delivery');

        $checkoutResponse = $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'country' => 'DE',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'phone' => '0999555555',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'note' => 'Handle with care',
        ]);

        $checkoutResponse
            ->assertCreated()
            ->assertJsonPath('data.order.shipping.country', 'DE')
            ->assertJsonPath('data.order.payment_method_label', 'الدفع عند الاستلام')
            ->assertJsonPath('data.order.payment_method_label_en', 'Cash on delivery')
            ->assertJsonFragment([
                'message' => 'Order placed successfully.',
                'status' => 'new',
                'payment_method' => 'cash_on_delivery',
            ])
            ->assertJsonPath('data.order.shipping.shipping_type', 'standard')
            ->assertJsonPath('data.order.discount', 10)
            ->assertJsonPath('data.order.total_price', 110);

        $this->assertDatabaseHas('carts', [
            'id' => $cart->id,
            'status' => 'new',
            'payment_method' => 'cash_on_delivery',
        ]);

        $this->assertDatabaseHas('shippings', [
            'cart_id' => $cart->id,
            'recipient_name' => 'Rama Ali',
            'wrapping_type' => null,
        ]);

        $this->assertDatabaseHas('products', [
            'id' => $product->id,
            'amount' => 5,
        ]);

        $trackingResponse = $this->getJson('/api/customers/orders/'.$cart->id.'/tracking');

        $trackingResponse
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Order tracking retrieved successfully.',
            ])
            ->assertJsonPath('data.order.status', 'new')
            ->assertJsonCount(4, 'data.order.tracking_steps');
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

    private function createProduct(string $name, float $price, int $amount): Product
    {
        $managerUser = User::query()->create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999000002',
            'email' => uniqid('manager_', true).'@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);

        $storeManager = StoreManager::query()->create([
            'user_id' => $managerUser->id,
            'status' => 'active',
        ]);

        $store = Store::query()->create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Damascene Art',
            'status' => 'active',
        ]);

        $category = Category::query()->create([
            'name' => 'Handmade Decor',
        ]);

        return Product::query()->create([
            'category_id' => $category->id,
            'name' => $name,
            'old_price' => $price,
            'new_price' => $price,
            'amount' => $amount,
            'status' => 'active',
            'average_rate' => 4.7,
        ]);
    }
}

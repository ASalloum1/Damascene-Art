<?php

namespace Tests\Feature\customers;

use App\Models\Admin;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\SpecialCoupon;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ApplyCouponToCartTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_apply_active_global_coupon_to_latest_in_progress_cart(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $admin = $this->createAdmin();

        Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 100,
            'total_price_after_coupon' => 100,
        ]);

        $latestCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);

        $product = $this->createProduct(200);
        ProductCart::query()->create([
            'cart_id' => $latestCart->id,
            'count' => 1,
            'sum_price' => 200,
            'product_id' => $product->id,
        ]);

        Coupon::query()->create([
            'admin_id' => $admin->id,
            'name' => 'Welcome Discount',
            'code' => 'WELCOME10',
            'type' => 'percentage',
            'value' => 10,
            'is_active' => true,
        ]);

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/carts/apply-coupon', [
            'code' => 'welcome10',
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Coupon applied successfully.',
            ])
            ->assertJsonFragment([
                'id' => $latestCart->id,
                'coupon_name' => 'WELCOME10',
            ]);

        $latestCart->refresh();

        $this->assertSame('WELCOME10', $latestCart->coupon_name);
        $this->assertSame(200.0, (float) $latestCart->total_price_before_coupon);
        $this->assertSame(180.0, (float) $latestCart->total_price_after_coupon);
    }

    public function test_customer_can_apply_his_special_coupon(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $admin = $this->createAdmin();

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);

        $product = $this->createProduct(120);
        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 120,
            'product_id' => $product->id,
        ]);

        SpecialCoupon::query()->create([
            'admin_id' => $admin->id,
            'customer_id' => $customer->id,
            'name' => 'VIP Customer Offer',
            'code' => 'VIP25',
            'type' => 'percentage',
            'value' => 25,
            'is_active' => true,
        ]);

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/carts/apply-coupon', [
            'coupon_code' => 'vip25',
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'id' => $cart->id,
                'coupon_name' => 'VIP25',
            ]);

        $cart->refresh();

        $this->assertSame(90.0, (float) $cart->total_price_after_coupon);
    }

    public function test_customer_cannot_apply_special_coupon_of_another_customer(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        [, $otherCustomer] = $this->createCustomer('other@example.com');
        $admin = $this->createAdmin();

        Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);

        SpecialCoupon::query()->create([
            'admin_id' => $admin->id,
            'customer_id' => $otherCustomer->id,
            'name' => 'Other Customer Offer',
            'code' => 'VIP25',
            'type' => 'percentage',
            'value' => 25,
            'is_active' => true,
        ]);

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/carts/apply-coupon', [
            'coupon_name' => 'VIP25',
        ]);

        $response
            ->assertStatus(404)
            ->assertJson([
                'message' => 'Coupon not found for your account.',
            ]);
    }

    public function test_customer_gets_not_found_when_he_has_no_in_progress_cart(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/carts/apply-coupon', [
            'code' => 'WELCOME10',
        ]);

        $response
            ->assertStatus(404)
            ->assertJson([
                'message' => 'No in progress cart found.',
            ]);
    }

    public function test_apply_coupon_returns_validation_error_when_code_is_missing(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/carts/apply-coupon', []);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['code']);
    }

    public function test_increment_keeps_coupon_discount_applied_after_cart_changes(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $admin = $this->createAdmin();
        $product = $this->createProduct(80);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 80,
            'total_price_after_coupon' => 80,
        ]);

        $productCart = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 80,
            'product_id' => $product->id,
        ]);

        Coupon::query()->create([
            'admin_id' => $admin->id,
            'name' => 'Spring Sale',
            'code' => 'SPRING15',
            'type' => 'percentage',
            'value' => 15,
            'is_active' => true,
        ]);

        $this->signInPortal($customerUser);

        $this->postJson('/api/customers/carts/apply-coupon', [
            'code' => 'SPRING15',
        ])->assertOk();

        $response = $this->postJson('/api/customers/product-carts/plus-one', [
            'product_cart_id' => $productCart->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Product cart quantity increased successfully.',
            ]);

        $cart->refresh();

        $this->assertSame('SPRING15', $cart->coupon_name);
        $this->assertSame(160.0, (float) $cart->total_price_before_coupon);
        $this->assertSame(136.0, (float) $cart->total_price_after_coupon);
    }

    public function test_customer_can_remove_the_applied_coupon(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $admin = $this->createAdmin();
        $product = $this->createProduct(200);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 200,
            'product_id' => $product->id,
        ]);
        Coupon::query()->create([
            'admin_id' => $admin->id,
            'name' => 'Welcome Discount',
            'code' => 'WELCOME10',
            'type' => 'percentage',
            'value' => 10,
            'is_active' => true,
        ]);

        $this->signInPortal($customerUser);
        $this->postJson('/api/customers/carts/apply-coupon', ['code' => 'WELCOME10'])->assertOk();
        $revisionWithCoupon = (int) $cart->refresh()->pricing_revision;

        $this->postJson('/api/customers/carts/remove-coupon')
            ->assertOk()
            ->assertJsonPath('message', 'Coupon removed successfully.')
            ->assertJsonPath('data.cart.id', $cart->id)
            ->assertJsonPath('data.cart.coupon_name', null);

        $cart->refresh();
        $this->assertNull($cart->coupon_name);
        $this->assertSame(200.0, (float) $cart->total_price_before_coupon);
        $this->assertSame(200.0, (float) $cart->total_price_after_coupon);
        // A price review approved with the coupon no longer matches.
        $this->assertSame($revisionWithCoupon + 1, (int) $cart->pricing_revision);

        $this->getJson('/api/customers/cart-summary')
            ->assertOk()
            ->assertJsonPath('data.cart.coupon_name', null)
            ->assertJsonPath('data.discount', 0);
    }

    public function test_remove_coupon_without_an_in_progress_cart_answers_not_found(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');
        $this->signInPortal($customerUser);

        $this->postJson('/api/customers/carts/remove-coupon')
            ->assertNotFound()
            ->assertExactJson(['message' => 'No in progress cart found.']);
    }

    public function test_remove_coupon_leaves_a_cart_without_a_coupon_as_it_is(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'coupon_name' => null,
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        $revision = (int) $cart->refresh()->pricing_revision;

        $this->signInPortal($customerUser);
        // A second tap on «إزالة» must not undo a price review the customer approved.
        $this->postJson('/api/customers/carts/remove-coupon')
            ->assertOk()
            ->assertJsonPath('data.cart.coupon_name', null);

        $this->assertSame($revision, (int) $cart->refresh()->pricing_revision);
    }

    public function test_remove_coupon_route_requires_authentication(): void
    {
        $this->postJson('/api/customers/carts/remove-coupon')->assertStatus(401);
    }

    public function test_apply_coupon_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/customers/carts/apply-coupon', [
            'code' => 'WELCOME10',
        ]);

        $response->assertStatus(401);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $email): array
    {
        $user = User::create([
            'first_name' => 'Coupon',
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

    private function createAdmin(): Admin
    {
        $user = User::create([
            'first_name' => 'Main',
            'last_name' => 'Admin',
            'phone' => fake()->numerify('0999######'),
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'admin',
        ]);

        return Admin::create([
            'user_id' => $user->id,
        ]);
    }

    private function createProduct(float $newPrice): Product
    {
        $storeManagerUser = User::create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => fake()->numerify('0999######'),
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'address' => 'Aleppo',
            'type' => 'store-manager',
        ]);

        $storeManager = StoreManager::create([
            'user_id' => $storeManagerUser->id,
            'status' => 'active',
        ]);

        $store = Store::create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Damascene Store '.fake()->unique()->numerify('##'),
            'address' => 'Aleppo',
            'status' => 'open',
        ]);

        $category = Category::create([
            'store_id' => $store->id,
            'name' => 'Decor '.fake()->unique()->numerify('##'),
        ]);

        return Product::create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror',
            'old_price' => $newPrice + 20,
            'new_price' => $newPrice,
            'amount' => 5,
            'image' => 'product.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);
    }
}

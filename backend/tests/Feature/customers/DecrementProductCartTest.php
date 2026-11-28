<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DecrementProductCartTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_decrement_product_cart_count_by_row_id(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $product = $this->createProduct('Mosaic Mirror', 80);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 160,
            'total_price_after_coupon' => 160,
        ]);

        $productCart = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 2,
            'sum_price' => 160,
            'product_id' => $product->id,
        ]);

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/product-carts/minus-one', [
            'id' => $productCart->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Product cart quantity decreased successfully.',
            ])
            ->assertJsonFragment([
                'id' => $cart->id,
                'status' => 'in-progres',
            ])
            ->assertJsonFragment([
                'id' => $productCart->id,
                'count' => 1,
                'product_id' => $product->id,
            ]);

        $productCart->refresh();
        $cart->refresh();

        $this->assertSame(1, $productCart->count);
        $this->assertSame(80.0, (float) $productCart->sum_price);
        $this->assertSame(80.0, (float) $cart->total_price_before_coupon);
        $this->assertSame(80.0, (float) $cart->total_price_after_coupon);
    }

    public function test_customer_removes_product_cart_row_when_count_reaches_zero(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $product = $this->createProduct('Mosaic Mirror', 80);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 80,
            'total_price_after_coupon' => 80,
        ]);

        $productCart = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 80,
            'product_id' => $product->id,
        ]);

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/product-carts/minus-one', [
            'id' => $productCart->id,
        ]);

        $response
            ->assertOk()
            ->assertJson([
                'message' => 'Product removed from cart successfully.',
                'data' => [
                    'product_cart' => null,
                ],
            ]);

        $this->assertDatabaseMissing('product_carts', [
            'id' => $productCart->id,
        ]);

        $cart->refresh();

        $this->assertSame(0.0, (float) $cart->total_price_before_coupon);
        $this->assertSame(0.0, (float) $cart->total_price_after_coupon);
    }

    public function test_customer_cannot_decrement_other_customer_product_cart_row(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');
        [$otherUser, $otherCustomer] = $this->createCustomer('other@example.com');
        unset($otherUser);

        $product = $this->createProduct('Mosaic Mirror', 80);

        $cart = Cart::query()->create([
            'customer_id' => $otherCustomer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 80,
            'total_price_after_coupon' => 80,
        ]);

        $productCart = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 80,
            'product_id' => $product->id,
        ]);

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/product-carts/minus-one', [
            'id' => $productCart->id,
        ]);

        $response
            ->assertStatus(404)
            ->assertJson([
                'message' => 'Product cart row not found for your in progress cart.',
            ]);
    }

    public function test_decrement_product_cart_route_requires_authentication(): void
    {
        $response = $this->postJson('/api/customers/product-carts/minus-one', [
            'id' => 1,
        ]);

        $response->assertStatus(401);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $email): array
    {
        $user = User::create([
            'first_name' => 'Cart',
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

    private function createProduct(string $name, float $newPrice): Product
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
            'name' => $name,
            'old_price' => $newPrice + 20,
            'new_price' => $newPrice,
            'amount' => 5,
            'image' => 'product.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);
    }
}

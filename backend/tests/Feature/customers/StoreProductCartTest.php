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

class StoreProductCartTest extends TestCase
{
    use RefreshDatabase;

    public function test_product_details_limit_the_quantity_to_online_stock_and_the_configured_order_maximum(): void
    {
        $product = $this->createProduct();
        $product->update(['amount' => 15]);
        $details = fn () => $this->postJson('/api/customers/products/details', ['product_id' => $product->id])->assertOk();

        $details()->assertJsonPath('data.product.amount', 15)
            ->assertJsonPath('data.product.max_quantity', 10);
        config(['cart.max_quantity_per_order' => 4]);
        $details()->assertJsonPath('data.product.max_quantity', 4);

        $balance = $product->stockBalances()->create([
            'store_id' => Store::where('system_key', 'online-store')->firstOrFail()->id,
            'quantity' => 5,
            'reserved_quantity' => 2,
        ]);
        $details()->assertJsonPath('data.product.amount', 3)
            ->assertJsonPath('data.product.max_quantity', 3)
            ->assertJsonMissingPath('data.product.stock_balances')
            ->assertJsonMissingPath('data.product.category.store_id');

        $balance->update(['quantity' => 2]);
        $details()->assertJsonPath('data.product.max_quantity', 0);
    }

    public function test_customer_can_add_product_to_product_carts_and_create_cart(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $product = $this->createProduct();

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 3,
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Product added to cart successfully.',
            ])
            ->assertJsonFragment([
                'customer_id' => $customer->id,
                'status' => 'in-progres',
            ])
            ->assertJsonFragment([
                'product_id' => $product->id,
                'count' => 3,
            ]);

        $this->assertDatabaseCount('carts', 1);
        $this->assertDatabaseCount('product_carts', 1);

        $cart = Cart::query()->firstOrFail();
        $productCart = ProductCart::query()->firstOrFail();

        $this->assertSame($cart->id, $productCart->cart_id);
        $this->assertSame('in-progres', $cart->status);
        $this->assertSame(240.0, (float) $cart->total_price_before_coupon);
        $this->assertSame(240.0, (float) $cart->total_price_after_coupon);
        $this->assertSame(240.0, (float) $productCart->sum_price);
        $this->assertSame(3, $productCart->count);
    }

    public function test_customer_reuses_existing_in_progress_cart(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $firstProduct = $this->createProduct(name: 'Mosaic Mirror', oldPrice: 100, newPrice: 80);
        $secondProduct = $this->createProduct(name: 'Wooden Box', oldPrice: 60, newPrice: 40);

        $existingCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 80,
            'total_price_after_coupon' => 80,
        ]);

        ProductCart::query()->create([
            'cart_id' => $existingCart->id,
            'count' => 1,
            'sum_price' => 80,
            'product_id' => $firstProduct->id,
        ]);

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/product-carts', [
            'product_id' => $secondProduct->id,
            'count' => 2,
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Product added to cart successfully.',
            ])
            ->assertJsonFragment([
                'id' => $existingCart->id,
                'status' => 'in-progres',
            ])
            ->assertJsonFragment([
                'product_id' => $secondProduct->id,
                'count' => 2,
            ]);

        $this->assertDatabaseCount('carts', 1);
        $this->assertDatabaseCount('product_carts', 2);

        $existingCart->refresh();

        $this->assertSame(160.0, (float) $existingCart->total_price_before_coupon);
        $this->assertSame(160.0, (float) $existingCart->total_price_after_coupon);

        $this->assertDatabaseHas('product_carts', [
            'cart_id' => $existingCart->id,
            'product_id' => $secondProduct->id,
            'count' => 2,
        ]);
    }

    public function test_store_product_cart_route_requires_authentication(): void
    {
        $product = $this->createProduct();

        $response = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
        ]);

        $response->assertStatus(401);
    }

    public function test_store_product_cart_returns_validation_errors_for_invalid_product(): void
    {
        [$customerUser] = $this->createCustomer();

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/product-carts', [
            'product_id' => 99999,
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['product_id']);
    }

    public function test_store_product_cart_returns_validation_errors_for_invalid_count(): void
    {
        [$customerUser] = $this->createCustomer();
        $product = $this->createProduct();

        $this->signInPortal($customerUser);

        $response = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 0,
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['count']);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(): array
    {
        $user = User::create([
            'first_name' => 'Cart',
            'last_name' => 'Customer',
            'phone' => '0999777555',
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

    private function createProduct(
        string $name = 'Mosaic Mirror',
        float $oldPrice = 100,
        float $newPrice = 80,
    ): Product {
        $storeManagerUser = User::create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999666444',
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
            'name' => 'Damascene Store',
            'address' => 'Aleppo',
            'status' => 'open',
        ]);

        $category = Category::firstOrCreate([
            'name' => 'Decor',
        ]);

        return Product::create([
            'category_id' => $category->id,
            'name' => $name,
            'old_price' => $oldPrice,
            'new_price' => $newPrice,
            'amount' => 5,
            'image' => 'mirror.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);
    }
}

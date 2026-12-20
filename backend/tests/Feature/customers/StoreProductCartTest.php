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

    public function test_increment_cannot_bypass_the_order_limit_or_changed_availability(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct();
        $this->signInPortal($user);
        config(['cart.max_quantity_per_order' => 3]);
        $row = $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 2])
            ->assertCreated()->json('data.product_cart.id');
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id])->assertCreated();
        $increment = fn () => $this->postJson('/api/customers/product-carts/plus-one', ['product_cart_id' => $row]);

        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.product_carts.0.max_quantity', 3)
            ->assertJsonPath('data.product_carts.1.max_quantity', 3);
        $increment()->assertUnprocessable()->assertJsonPath('code', 'cart_quantity_limit');
        $product->update(['amount' => 0]);
        $increment()->assertConflict()->assertJsonPath('code', 'sold_out');
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.count', 3);
    }

    public function test_hidden_products_and_inactive_categories_reject_direct_adds_without_disclosing_the_reason(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct();
        $this->signInPortal($user);
        $add = fn () => $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])
            ->assertNotFound()->assertJsonPath('code', 'product_unavailable');

        $product->update(['status' => 'hidden']);
        $add()->assertJsonPath('message', 'This product is no longer available.');
        $this->withHeader('Accept-Language', 'ar');
        $product->update(['status' => 'available', 'online_hidden' => true]);
        $add()->assertJsonPath('message', 'This product is no longer available.');
        $product->update(['online_hidden' => false]);
        $product->category->update(['is_active' => false]);
        $add()->assertJsonPath('message', 'This product is no longer available.');
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.cart', null);
    }

    public function test_a_sold_out_product_rejects_direct_adds_in_both_languages(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct();
        $product->update(['amount' => 0]);
        $this->signInPortal($user);

        foreach (['en', 'ar'] as $language) {
            $this->withHeader('Accept-Language', $language)
                ->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])
                ->assertConflict()->assertExactJson(['code' => 'sold_out', 'message' => 'This product is sold out.', 'max_quantity' => 0]);
        }
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.cart', null);
    }

    public function test_add_rechecks_online_stock_including_existing_rows_without_holding_stock(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct();
        $balance = $product->stockBalances()->create([
            'store_id' => Store::where('system_key', 'online-store')->firstOrFail()->id,
            'quantity' => 4,
            'reserved_quantity' => 1,
        ]);
        $item = ['product_id' => $product->id];
        $this->signInPortal($user);
        $this->postJson('/api/customers/products/details', $item)->assertOk()->assertJsonPath('data.product.max_quantity', 3);
        $this->postJson('/api/customers/product-carts', $item + ['count' => 2])
            ->assertCreated()->assertJsonMissingPath('data.product_cart.product.stock_balances');
        $this->postJson('/api/customers/products/details', $item)->assertOk()->assertJsonPath('data.product.amount', 3);

        $balance->update(['reserved_quantity' => 2]);
        $this->postJson('/api/customers/product-carts', $item + ['count' => 1])
            ->assertConflict()->assertExactJson([
                'code' => 'insufficient_stock',
                'message' => 'The requested quantity exceeds available stock.',
                'max_quantity' => 2,
            ]);
        $this->withHeader('Accept-Language', 'ar')->postJson('/api/customers/product-carts', $item)
            ->assertConflict()->assertJsonPath('message', 'The requested quantity exceeds available stock.');
        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.count', 2)->assertJsonPath('data.product_carts.0.available_quantity', 2);
    }

    public function test_order_limit_counts_all_rows_for_the_product_and_rejects_an_extra_unit(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct(newPrice: 85.50);
        $product->update(['amount' => 15]);
        $this->signInPortal($user);
        $item = ['product_id' => $product->id, 'new_price' => 1, 'sum_price' => 1];

        $this->postJson('/api/customers/product-carts', $item + ['count' => 11])
            ->assertUnprocessable()->assertJsonPath('code', 'cart_quantity_limit')
            ->assertJsonPath('message', 'This exceeds the per-order limit for this product.')
            ->assertJsonValidationErrors('count');
        config(['cart.max_quantity_per_order' => 4]);
        $this->postJson('/api/customers/product-carts', $item + ['count' => 2])
            ->assertCreated()->assertJsonPath('data.product_cart.sum_price', 171);
        $this->postJson('/api/customers/product-carts', $item + ['count' => 2])->assertCreated();
        $this->withHeader('Accept-Language', 'ar')->postJson('/api/customers/product-carts', $item)
            ->assertUnprocessable()->assertJsonPath('code', 'cart_quantity_limit')
            ->assertJsonPath('message', 'This exceeds the per-order limit for this product.');
        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.count', 4)->assertJsonPath('data.subtotal', 342);
    }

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

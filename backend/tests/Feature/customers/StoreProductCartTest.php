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

    public function test_cart_and_checkout_summary_use_the_products_english_display_name(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        $product = $this->createProduct('مرآة موزاييك');
        $product->update(['name_en' => 'Mosaic Mirror']);
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id])->assertCreated()
            ->assertJsonPath('data.cart.product_carts.0.product.english_name', 'Mosaic Mirror');

        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.product_carts.0.product.name', 'مرآة موزاييك')
            ->assertJsonPath('data.product_carts.0.product.english_name', 'Mosaic Mirror')
            ->assertJsonMissingPath('data.product_carts.0.product.name_en');
    }

    public function test_product_limit_applies_across_additions_and_increments_without_disclosing_the_balance(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        $product = $this->createProduct();
        $product->update(['amount' => 8, 'max_quantity_per_order' => 3]);
        $item = ['product_id' => $product->id];
        $this->postJson('/api/customers/products/details', $item)->assertOk()
            ->assertJsonMissingPath('data.product.max_quantity_per_order')
            ->assertJsonPath('data.product.max_quantity', 3);
        $line = $this->postJson('/api/customers/product-carts', $item)->assertCreated()->json('data.product_cart.id');
        $this->postJson('/api/customers/product-carts', $item + ['count' => 2])->assertCreated();
        $this->postJson('/api/customers/product-carts', $item)->assertUnprocessable()
            ->assertJsonPath('code', 'cart_quantity_limit')->assertJsonPath('max_quantity', 3);
        $this->postJson('/api/customers/product-carts/plus-one', ['product_cart_id' => $line])
            ->assertUnprocessable()->assertJsonPath('max_quantity', 3);
        config(['cart.max_quantity_per_order' => 2]);
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.count', 3)
            ->assertJsonPath('data.product_carts.*.max_quantity', [2]);
    }

    public function test_a_product_that_is_in_the_cart_already_raises_its_line(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        $product = $this->createProduct();
        $other = $this->createProduct('Copper Tray');
        $add = fn (int $id, int $count) => $this->postJson('/api/customers/product-carts', ['product_id' => $id, 'count' => $count])->assertCreated();

        $line = $add($product->id, 1)->json('data.product_cart.id');
        $add($other->id, 1);
        $add($product->id, 2)->assertJsonPath('data.product_cart.id', $line)->assertJsonPath('data.product_cart.count', 3)
            ->assertJsonPath('data.product_cart.current_sum_price', 240);
        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.product_carts.*.count', [3, 1])
            ->assertJsonPath('data.price_review_required', false);

        // The next one adds two lines that a cart kept from before into one.
        ProductCart::query()->create(['cart_id' => ProductCart::query()->findOrFail($line)->cart_id, 'product_id' => $product->id, 'count' => 1, 'sum_price' => $product->new_price]);
        $this->getJson('/api/customers/cart-summary')->assertJsonPath('data.product_carts.*.count', [3, 1, 1]);
        $add($product->id, 1)->assertJsonPath('data.product_cart.id', $line)->assertJsonPath('data.product_cart.count', 5);
        $this->getJson('/api/customers/cart-summary')->assertJsonPath('data.product_carts.*.count', [5, 1])->assertJsonPath('data.price_review_required', false);
    }

    public function test_only_a_single_available_unit_changes_the_product_limit(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        $product = $this->createProduct();
        $product->update(['max_quantity_per_order' => 4]);
        $balance = $product->stockBalances()->create([
            'store_id' => Store::where('system_key', 'online-store')->sole()->id,
            'quantity' => 3, 'reserved_quantity' => 1,
        ]);
        $item = ['product_id' => $product->id];
        $details = fn () => $this->postJson('/api/customers/products/details', $item)->assertOk()
            ->assertJsonMissingPath('data.product.amount')->assertJsonMissingPath('data.product.available_quantity')
            ->assertJsonMissingPath('data.product.stock_balances');
        $details()->assertJsonPath('data.product.max_quantity', 4);
        $balance->update(['reserved_quantity' => 2]);
        $details()->assertJsonPath('data.product.max_quantity', 1);
        $this->postJson('/api/customers/product-carts', $item)->assertCreated()
            ->assertJsonPath('data.product_cart.product.max_quantity', 1);
        $this->postJson('/api/customers/product-carts', $item)->assertUnprocessable()
            ->assertJsonPath('code', 'cart_quantity_limit')->assertJsonPath('max_quantity', 1);
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.count', 1)
            ->assertJsonPath('data.product_carts.0.max_quantity', 1);
    }

    public function test_nested_customer_cart_products_never_disclose_stock_and_shortage_checks_cover_all_rows(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct();
        $this->signInPortal($user);
        config(['cart.max_quantity_per_order' => 7]);
        $add = fn () => $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 2])
            ->assertCreated()->assertJsonMissingPath('data.product_cart.product.amount')
            ->assertJsonMissingPath('data.cart.product_carts.0.product.amount')
            ->assertJsonPath('data.product_cart.product.max_quantity', 7)->json('data.product_cart.id');
        $line = ['product_cart_id' => $add()];
        // A cart from before one product had one line.
        ProductCart::query()->findOrFail($line['product_cart_id'])->replicate()->save();
        $product->update(['amount' => 3]);
        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonMissingPath('data.cart.product_carts.0.product.amount')
            ->assertJsonMissingPath('data.product_carts.0.product.amount')
            ->assertJsonMissingPath('data.product_carts.0.available_quantity')
            ->assertJsonPath('data.product_carts.*.max_quantity', [7, 7])
            ->assertJsonPath('data.product_carts.*.in_stock', [true, true])
            ->assertJsonPath('data.product_carts.*.quantity_available', [false, false]);
        $this->getJson('/api/customers/carts/in-progres')->assertOk()->assertJsonMissingPath('data.cart.product_carts.0.product.amount');
        $this->postJson('/api/customers/product-carts/minus-one', $line)->assertOk()
            ->assertJsonMissingPath('data.product_cart.product.amount')
            ->assertJsonPath('data.product_cart.quantity_available', true);
        $this->postJson('/api/customers/product-carts/plus-one', $line)->assertConflict()
            ->assertExactJson(['code' => 'insufficient_stock', 'message' => 'The requested quantity exceeds available stock.']);
        $product->update(['amount' => 4]);
        $this->postJson('/api/customers/product-carts/plus-one', $line)->assertOk()
            ->assertJsonMissingPath('data.product_cart.product.amount')
            ->assertJsonPath('data.product_cart.product.max_quantity', 7);
    }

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
            ->assertJsonPath('data.product_carts.*.max_quantity', [3]);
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

    public function test_sold_out_additions_return_the_same_english_api_error_for_both_language_headers(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct();
        $product->update(['amount' => 0]);
        $this->signInPortal($user);

        foreach (['en', 'ar'] as $language) {
            $this->withHeader('Accept-Language', $language)
                ->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])
                ->assertConflict()->assertExactJson(['code' => 'sold_out', 'message' => 'This product is sold out.']);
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
        $this->postJson('/api/customers/products/details', $item)->assertOk()->assertJsonPath('data.product.max_quantity', config('cart.max_quantity_per_order'));
        $this->postJson('/api/customers/product-carts', $item + ['count' => 2])
            ->assertCreated()->assertJsonMissingPath('data.product_cart.product.stock_balances');
        $this->postJson('/api/customers/products/details', $item)->assertOk()->assertJsonMissingPath('data.product.amount')->assertJsonPath('data.product.in_stock', true);

        $balance->update(['reserved_quantity' => 2]);
        $this->postJson('/api/customers/product-carts', $item + ['count' => 1])
            ->assertConflict()->assertExactJson([
                'code' => 'insufficient_stock',
                'message' => 'The requested quantity exceeds available stock.',
            ]);
        $this->withHeader('Accept-Language', 'ar')->postJson('/api/customers/product-carts', $item)
            ->assertConflict()->assertJsonPath('message', 'The requested quantity exceeds available stock.');
        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.count', 2)->assertJsonMissingPath('data.product_carts.0.available_quantity')->assertJsonPath('data.product_carts.0.in_stock', true);
    }

    public function test_order_limit_counts_all_rows_for_the_product_and_rejects_an_extra_unit(): void
    {
        [$user] = $this->createCustomer();
        $product = $this->createProduct(newPrice: 85.50);
        $product->update(['amount' => 15]);
        $this->signInPortal($user);
        $item = ['product_id' => $product->id, 'new_price' => 1, 'sum_price' => 1];

        $this->postJson('/api/customers/product-carts', $item + ['count' => 6])
            ->assertUnprocessable()->assertJsonPath('code', 'cart_quantity_limit')
            ->assertJsonPath('max_quantity', 5)
            ->assertJsonPath('message', 'This exceeds the per-order limit for this product.')
            ->assertJsonValidationErrors('count');
        config(['cart.max_quantity_per_order' => 4]);
        $this->postJson('/api/customers/product-carts', $item + ['count' => 2])
            ->assertCreated()->assertJsonPath('data.product_cart.sum_price', 171);
        $this->postJson('/api/customers/product-carts', $item + ['count' => 2])->assertCreated();
        $this->withHeader('Accept-Language', 'ar')->postJson('/api/customers/product-carts', $item)
            ->assertUnprocessable()->assertJsonPath('code', 'cart_quantity_limit')
            ->assertJsonPath('cart_count', 4)
            ->assertJsonPath('message', 'This exceeds the per-order limit for this product.');
        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.count', 4)->assertJsonPath('data.subtotal', 342);
    }

    public function test_product_details_return_availability_and_only_the_configured_limit(): void
    {
        $product = $this->createProduct();
        $product->update(['amount' => 15]);
        $details = fn () => $this->postJson('/api/customers/products/details', ['product_id' => $product->id])->assertOk();

        $details()->assertJsonMissingPath('data.product.amount')->assertJsonPath('data.product.in_stock', true)
            ->assertJsonPath('data.product.max_quantity', config('cart.max_quantity_per_order'));
        config(['cart.max_quantity_per_order' => 4]);
        $details()->assertJsonPath('data.product.max_quantity', 4);

        $balance = $product->stockBalances()->create([
            'store_id' => Store::where('system_key', 'online-store')->firstOrFail()->id,
            'quantity' => 5,
            'reserved_quantity' => 2,
        ]);
        $details()->assertJsonMissingPath('data.product.amount')->assertJsonPath('data.product.in_stock', true)
            ->assertJsonPath('data.product.max_quantity', 4)
            ->assertJsonMissingPath('data.product.stock_balances')
            ->assertJsonMissingPath('data.product.category.store_id');

        $balance->update(['quantity' => 2]);
        $details()->assertJsonPath('data.product.max_quantity', 4)->assertJsonPath('data.product.in_stock', false);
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

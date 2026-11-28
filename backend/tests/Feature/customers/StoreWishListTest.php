<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StoreWishListTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_add_product_to_wishlist(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $product = $this->createProduct();

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/wish-lists', [
            'product_id' => $product->id,
        ]);

        $response
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'Product added to wishlist successfully.',
            ])
            ->assertJsonFragment([
                'customer_id' => $customer->id,
                'products_id' => $product->id,
            ]);

        $this->assertDatabaseHas('wish_lists', [
            'customer_id' => $customer->id,
            'products_id' => $product->id,
        ]);
    }

    public function test_customer_cannot_add_duplicate_product_to_wishlist(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $product = $this->createProduct();

        $this->authenticateWithToken($customerUser);

        $this->postJson('/api/customers/wish-lists', [
            'product_id' => $product->id,
        ])->assertCreated();

        $response = $this->postJson('/api/customers/wish-lists', [
            'product_id' => $product->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Product is already in wishlist.',
            ]);

        $this->assertDatabaseCount('wish_lists', 1);
        $this->assertDatabaseHas('wish_lists', [
            'customer_id' => $customer->id,
            'products_id' => $product->id,
        ]);
    }

    public function test_store_wishlist_route_requires_authentication(): void
    {
        $product = $this->createProduct();

        $response = $this->postJson('/api/customers/wish-lists', [
            'product_id' => $product->id,
        ]);

        $response->assertStatus(401);
    }

    public function test_store_wishlist_returns_validation_errors_for_invalid_product(): void
    {
        [$customerUser] = $this->createCustomer();

        $this->authenticateWithToken($customerUser);

        $response = $this->postJson('/api/customers/wish-lists', [
            'product_id' => 999,
        ]);

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['product_id']);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(): array
    {
        $user = User::create([
            'first_name' => 'Wishlist',
            'last_name' => 'Customer',
            'phone' => '0999888777',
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

    private function createProduct(): Product
    {
        $storeManagerUser = User::create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999777666',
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
            'name' => 'Main Store',
            'address' => 'Aleppo',
            'status' => 'active',
        ]);

        $category = Category::create([
            'store_id' => $store->id,
            'name' => 'Decor',
        ]);

        return Product::create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror',
            'old_price' => 100,
            'new_price' => 80,
            'amount' => 5,
            'image' => 'mirror.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);
    }
}

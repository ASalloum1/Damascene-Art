<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Models\WishList;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ShowWishListTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_his_wishlist_with_products(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        [$otherCustomerUser, $otherCustomer] = $this->createCustomer('other@example.com');
        unset($otherCustomerUser);

        $firstProduct = $this->createProduct('Mosaic Mirror');
        $secondProduct = $this->createProduct('Damascene Box');
        $otherProduct = $this->createProduct('Hidden Tray');

        $firstWishList = WishList::query()->create([
            'customer_id' => $customer->id,
            'products_id' => $firstProduct->id,
        ]);

        $latestWishList = WishList::query()->create([
            'customer_id' => $customer->id,
            'products_id' => $secondProduct->id,
        ]);

        WishList::query()->create([
            'customer_id' => $otherCustomer->id,
            'products_id' => $otherProduct->id,
        ]);

        $this->signInPortal($customerUser);

        $response = $this->getJson('/api/customers/wish-lists');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Wishlist retrieved successfully.',
            ])
            ->assertJsonStructure([
                'message',
                'data' => [
                    'wish_lists' => [
                        [
                            'id',
                            'customer_id',
                            'products_id',
                            'created_at',
                            'updated_at',
                            'product' => [
                                'id',
                                'name',
                            ],
                        ],
                    ],
                ],
            ]);

        $this->assertCount(2, $response->json('data.wish_lists'));
        $this->assertSame($latestWishList->id, $response->json('data.wish_lists.0.id'));
        $this->assertSame($secondProduct->id, $response->json('data.wish_lists.0.products_id'));
        $this->assertSame($secondProduct->name, $response->json('data.wish_lists.0.product.name'));
        // The wishlist page shows each product's category by name.
        $this->assertSame($secondProduct->category->name, $response->json('data.wish_lists.0.product.category.name'));
        $this->assertSame($firstWishList->id, $response->json('data.wish_lists.1.id'));
        $this->assertNotContains($otherCustomer->id, array_column($response->json('data.wish_lists'), 'customer_id'));
    }

    public function test_customer_gets_empty_wishlist_when_he_has_no_items(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->signInPortal($customerUser);

        $response = $this->getJson('/api/customers/wish-lists');

        $response
            ->assertOk()
            ->assertJson([
                'message' => 'Wishlist retrieved successfully.',
                'data' => [
                    'wish_lists' => [],
                ],
            ]);
    }

    public function test_show_wishlist_route_requires_authentication(): void
    {
        $response = $this->getJson('/api/customers/wish-lists');

        $response->assertStatus(401);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $email): array
    {
        $user = User::create([
            'first_name' => 'Wishlist',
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

    private function createProduct(string $name): Product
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
            'old_price' => 100,
            'new_price' => 80,
            'amount' => 5,
            'image' => 'product.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);
    }
}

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

class DeleteWishListTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_removes_a_product_from_their_wishlist(): void
    {
        [$customerUser, $customer] = $this->createCustomer('0999888701');
        $product = $this->createProduct();
        $wishList = WishList::query()->create(['customer_id' => $customer->id, 'products_id' => $product->id]);

        $this->signInPortal($customerUser);

        $this->deleteJson("/api/customers/wish-lists/{$wishList->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Product removed from wishlist successfully.');

        $this->assertDatabaseMissing('wish_lists', ['id' => $wishList->id]);
        $this->getJson('/api/customers/wish-lists')->assertOk()->assertJsonCount(0, 'data.wish_lists');
    }

    public function test_customer_cannot_remove_another_customers_wishlist_row(): void
    {
        [$ownerUser, $owner] = $this->createCustomer('0999888702');
        [$otherUser] = $this->createCustomer('0999888703');
        $product = $this->createProduct();
        $wishList = WishList::query()->create(['customer_id' => $owner->id, 'products_id' => $product->id]);

        $this->signInPortal($otherUser);

        $this->deleteJson("/api/customers/wish-lists/{$wishList->id}")
            ->assertNotFound()
            ->assertJsonPath('message', 'Wishlist item not found for your account.');

        $this->assertDatabaseHas('wish_lists', ['id' => $wishList->id, 'customer_id' => $owner->id]);

        $this->signInPortal($ownerUser);
        $this->getJson('/api/customers/wish-lists')->assertOk()->assertJsonCount(1, 'data.wish_lists');
    }

    public function test_removing_a_row_that_is_already_gone_returns_not_found(): void
    {
        [$customerUser] = $this->createCustomer('0999888704');

        $this->signInPortal($customerUser);

        $this->deleteJson('/api/customers/wish-lists/999')->assertNotFound();
    }

    public function test_delete_wishlist_route_requires_authentication(): void
    {
        [, $customer] = $this->createCustomer('0999888705');
        $product = $this->createProduct();
        $wishList = WishList::query()->create(['customer_id' => $customer->id, 'products_id' => $product->id]);

        $this->deleteJson("/api/customers/wish-lists/{$wishList->id}")->assertUnauthorized();

        $this->assertDatabaseHas('wish_lists', ['id' => $wishList->id]);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $phone): array
    {
        $user = User::create([
            'first_name' => 'Wishlist',
            'last_name' => 'Customer',
            'phone' => $phone,
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        return [$user, Customer::create(['user_id' => $user->id])];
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

        $storeManager = StoreManager::create(['user_id' => $storeManagerUser->id, 'status' => 'active']);
        $store = Store::create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Main Store',
            'address' => 'Aleppo',
            'status' => 'active',
        ]);
        $category = Category::create(['store_id' => $store->id, 'name' => 'Decor']);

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

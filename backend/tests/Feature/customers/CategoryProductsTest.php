<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CategoryProductsTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_products_for_a_category(): void
    {
        $managerUser = User::create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999888888',
            'email' => 'manager@example.com',
            'password' => 'password123',
            'address' => 'Aleppo',
            'type' => 'store-manager',
        ]);

        $storeManager = StoreManager::create([
            'user_id' => $managerUser->id,
            'status' => 'active',
        ]);

        $store = Store::create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Damascene Store',
            'address' => 'Aleppo',
            'status' => 'open',
        ]);

        $decor = Category::create([
            'store_id' => $store->id,
            'name' => 'Decor',
        ]);

        $accessories = Category::create([
            'store_id' => $store->id,
            'name' => 'Accessories',
        ]);

        Product::create([
            'category_id' => $decor->id,
            'name' => 'Mosaic Mirror',
            'old_price' => 100,
            'new_price' => 80,
            'amount' => 5,
            'image' => 'mirror.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);

        Product::create([
            'category_id' => $decor->id,
            'name' => 'Wooden Frame',
            'old_price' => 60,
            'new_price' => 45,
            'amount' => 8,
            'image' => 'frame.jpg',
            'status' => 'available',
            'average_rate' => 4.2,
        ]);

        Product::create([
            'category_id' => $accessories->id,
            'name' => 'Copper Ring',
            'old_price' => 30,
            'new_price' => 25,
            'amount' => 12,
            'image' => 'ring.jpg',
            'status' => 'available',
            'average_rate' => 4.0,
        ]);

        $response = $this->postJson('/api/customers/products/by-category', [
            'id' => $decor->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Products retrieved successfully.',
                'id' => $decor->id,
                'name' => 'Decor',
            ])
            ->assertJsonCount(2, 'data.products')
            ->assertJsonMissing([
                'name' => 'Copper Ring',
            ]);
    }

    public function test_category_products_route_is_public(): void
    {
        $response = $this->postJson('/api/customers/products/by-category', [
            'id' => 1,
        ]);

        $response->assertStatus(422);
    }
}

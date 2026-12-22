<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductByCategoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_products_by_category_id_in_body(): void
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

        $category = Category::create([
            'name' => 'Decor',
        ]);

        Product::create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror',
            'old_price' => 120,
            'new_price' => 95,
            'amount' => 10,
            'image' => 'mosaic-mirror.jpg',
            'status' => 'available',
            'average_rate' => 4.6,
        ]);

        Product::create([
            'category_id' => $category->id,
            'name' => 'Wooden Box',
            'old_price' => 55,
            'new_price' => 42,
            'amount' => 18,
            'image' => 'wooden-box.jpg',
            'status' => 'available',
            'average_rate' => 4.3,
        ]);

        $response = $this->postJson('/api/customers/products/by-category', [
            'id' => $category->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Products retrieved successfully.',
                'name' => 'Decor',
            ])
            ->assertJsonCount(2, 'data.products')
            // Customers never see the supplying branch (ADR 0041).
            ->assertJsonMissingPath('data.category.store_id')
            ->assertJsonMissingPath('data.products.0.category.store_id')
            ->assertJsonStructure([
                'message',
                'data' => [
                    'category' => ['id', 'name', 'created_at', 'updated_at'],
                    'products' => [
                        ['id', 'category_id', 'name', 'old_price', 'new_price', 'in_stock', 'image', 'status', 'average_rate', 'created_at', 'updated_at'],
                    ],
                ],
            ])
            // Customers never receive the stock count (D14).
            ->assertJsonMissingPath('data.products.0.amount');
    }

    public function test_products_by_category_returns_validation_error_for_invalid_category(): void
    {
        $response = $this->postJson('/api/customers/products/by-category', [
            'id' => 99999,
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonStructure([
                'message',
                'errors' => ['category_id'],
            ]);
    }
}

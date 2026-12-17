<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductShowTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_retrieve_single_product_by_id_in_body(): void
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
            'store_id' => $store->id,
            'name' => 'Decor',
        ]);

        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror',
            'old_price' => 100,
            'new_price' => 80,
            'amount' => 5,
            'image' => 'mirror.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);

        $response = $this->postJson('/api/customers/products/details', [
            'id' => $product->id,
        ]);

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Product retrieved successfully.',
            ])
            ->assertJsonFragment([
                'id' => $product->id,
                'name' => 'Mosaic Mirror',
                'category_id' => $category->id,
            ])
            ->assertJsonFragment([
                'name' => 'Decor',
            ])
            // Customers never see the supplying branch (ADR 0041).
            ->assertJsonMissingPath('data.product.category.store_id')
            ->assertJsonStructure([
                'message',
                'data' => [
                    'product' => [
                        'id',
                        'category_id',
                        'name',
                        'old_price',
                        'new_price',
                        'amount',
                        'image',
                        'status',
                        'average_rate',
                        'created_at',
                        'updated_at',
                        'category' => [
                            'id',
                            'name',
                            'created_at',
                            'updated_at',
                        ],
                    ],
                ],
            ]);
    }

    public function test_product_show_returns_validation_errors_for_invalid_product(): void
    {
        $response = $this->postJson('/api/customers/products/details', [
            'id' => 99999,
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'Validation failed.',
            ])
            ->assertJsonStructure([
                'message',
                'errors' => ['product_id'],
            ]);
    }
}

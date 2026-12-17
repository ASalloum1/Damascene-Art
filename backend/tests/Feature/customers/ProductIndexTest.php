<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductIndexTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_all_products_with_their_categories(): void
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
            'category_id' => $accessories->id,
            'name' => 'Copper Ring',
            'old_price' => 30,
            'new_price' => 25,
            'amount' => 12,
            'image' => 'ring.jpg',
            'status' => 'available',
            'average_rate' => 4.0,
        ]);

        $response = $this->getJson('/api/customers/products');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Products retrieved successfully.',
                'name' => 'Mosaic Mirror',
            ])
            ->assertJsonFragment([
                'name' => 'Decor',
            ])
            ->assertJsonFragment([
                'name' => 'Copper Ring',
            ])
            ->assertJsonFragment([
                'name' => 'Accessories',
            ])
            ->assertJsonCount(2, 'data.products')
            // Customers never see the supplying branch (ADR 0041).
            ->assertJsonMissingPath('data.products.0.category.store_id')
            ->assertJsonStructure([
                'message',
                'data' => [
                    'products' => [
                        [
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
                            'category' => ['id', 'name', 'created_at', 'updated_at'],
                        ],
                    ],
                ],
            ]);
    }

    public function test_customer_products_route_is_public(): void
    {
        $response = $this->getJson('/api/customers/products');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Products retrieved successfully.',
            ]);
    }
}

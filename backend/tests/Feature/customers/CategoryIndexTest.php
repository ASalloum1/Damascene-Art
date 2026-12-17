<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CategoryIndexTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_all_categories(): void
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

        Category::create([
            'store_id' => $store->id,
            'name' => 'Decor',
        ]);

        Category::create([
            'store_id' => $store->id,
            'name' => 'Accessories',
        ]);

        $response = $this->getJson('/api/customers/categories');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Categories retrieved successfully.',
            ])
            ->assertJsonCount(2, 'data.categories')
            // Customers never see the supplying branch (ADR 0041).
            ->assertJsonMissingPath('data.categories.0.store_id')
            ->assertJsonStructure([
                'message',
                'data' => [
                    'categories' => [
                        ['id', 'name', 'created_at', 'updated_at'],
                    ],
                ],
            ]);
    }

    public function test_customer_categories_route_is_public(): void
    {
        $response = $this->getJson('/api/customers/categories');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Categories retrieved successfully.',
            ]);
    }
}

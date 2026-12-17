<?php

namespace Tests\Feature\customers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Database\Seeders\CatalogSeeder;
use Database\Seeders\E2ECheckoutInventorySeeder;
use Database\Seeders\E2ECustomerCategoryOrderSeeder;
use Database\Seeders\UserRoleSeeder;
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

        foreach (['Decor', 'Accessories'] as $name) {
            $category = Category::create([
                'store_id' => $store->id,
                'name' => $name,
            ]);
            $this->createVisibleProduct($category, "{$name} piece");
        }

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
                        ['id', 'name', 'products_count', 'created_at', 'updated_at'],
                    ],
                ],
            ]);
    }

    public function test_customers_see_only_categories_with_a_visible_product_in_the_saved_order_and_visible_counts(): void
    {
        $later = Category::create(['name' => 'زجاجيات', 'position' => 2]);
        $first = Category::create(['name' => 'نحاسيات', 'position' => 1]);
        $empty = Category::create(['name' => 'فضيات', 'position' => 3]);
        $onlyHidden = Category::create(['name' => 'أقمشة', 'position' => 4]);
        $this->createVisibleProduct($later, 'فانوس زجاجي');
        $this->createVisibleProduct($first, 'صينية نحاس');
        $this->createVisibleProduct($first, 'إبريق نحاس');
        $this->createVisibleProduct($first, 'مبخرة نحاس')->update(['online_hidden' => true]);
        $this->createVisibleProduct($onlyHidden, 'شال حرير')->update(['status' => 'hidden']);
        $this->createVisibleProduct(null, 'شمعدان خشب');

        $this->getJson('/api/customers/categories')
            ->assertOk()
            ->assertJsonCount(2, 'data.categories')
            ->assertJsonPath('data.categories.0.id', $first->id)
            ->assertJsonPath('data.categories.0.products_count', 2)
            ->assertJsonPath('data.categories.1.id', $later->id)
            ->assertJsonPath('data.categories.1.products_count', 1)
            ->assertJsonMissing(['id' => $empty->id])
            ->assertJsonMissing(['id' => $onlyHidden->id]);
    }

    public function test_customer_e2e_seed_lists_its_saved_order_without_empty_or_hidden_only_categories(): void
    {
        $this->seed([UserRoleSeeder::class, CatalogSeeder::class, E2ECheckoutInventorySeeder::class, E2ECustomerCategoryOrderSeeder::class]);

        $categories = collect($this->getJson('/api/customers/categories')->assertOk()->json('data.categories'));

        $this->assertSame(E2ECustomerCategoryOrderSeeder::SAVED_ORDER, $categories->pluck('name')->all());
        $this->assertSame([2, 2, 2, 2, 1], $categories->pluck('products_count')->all());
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

    private function createVisibleProduct(?Category $category, string $name): Product
    {
        return Product::create([
            'category_id' => $category?->id,
            'name' => $name,
            'old_price' => 50,
            'new_price' => 40,
            'amount' => 3,
            'status' => 'active',
        ]);
    }
}

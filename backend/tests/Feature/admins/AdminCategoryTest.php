<?php

namespace Tests\Feature\admins;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Database\Seeders\E2ECategoriesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class AdminCategoryTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_can_list_create_update_reorder_and_delete_categories_moving_products(): void
    {
        $admin = $this->createAdmin();
        [$branchManager] = $this->createStoreManagerWithStore();

        $first = Category::create(['name' => 'نحاسيات', 'name_en' => 'Copperware', 'position' => 1]);
        $second = Category::create(['name' => 'شناتي جلد', 'name_en' => 'Leather Bags', 'position' => 2]);
        $empty = Category::create(['name' => 'إكسسوارات تراثية', 'name_en' => null, 'position' => 3]);

        $productInFirst = Product::create([
            'category_id' => $first->id,
            'name' => 'صينية نحاس محفورة',
            'old_price' => 100,
            'new_price' => 90,
            'amount' => 5,
            'status' => 'active',
        ]);

        Product::create([
            'category_id' => null,
            'name' => 'فانوس زجاجي',
            'old_price' => 60,
            'new_price' => 50,
            'amount' => 3,
            'status' => 'active',
        ]);

        $this->signInPortal($admin);

        // List with real counts and order
        $list = $this->getJson('/api/admin/categories');
        $list->assertOk()
            ->assertJsonPath('data.uncategorized_count', 1)
            ->assertJsonPath('data.total_products_count', 2)
            ->assertJsonPath('data.categories.0.id', $first->id)
            ->assertJsonPath('data.categories.0.is_active', true)
            ->assertJsonPath('data.categories.0.products_count', 1)
            ->assertJsonPath('data.categories.2.products_count', 0);

        // Create
        $created = $this->postJson('/api/admin/categories', [
            'name' => 'صناديق موزاييك',
            'name_en' => 'Mosaic Boxes',
        ]);
        $created->assertCreated()
            ->assertJsonPath('data.category.name', 'صناديق موزاييك')
            ->assertJsonPath('data.category.name_en', 'Mosaic Boxes')
            ->assertJsonPath('data.category.is_active', true)
            ->assertJsonPath('data.category.position', 4);
        $createdId = $created->json('data.category.id');

        // Duplicate name rejected
        $this->postJson('/api/admin/categories', ['name' => 'صناديق موزاييك'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('name');

        // Rename
        $this->putJson("/api/admin/categories/{$createdId}", [
            'name' => 'صناديق موزاييك دمشقية',
            'name_en' => '',
        ])->assertOk()
            ->assertJsonPath('data.category.name', 'صناديق موزاييك دمشقية')
            ->assertJsonPath('data.category.name_en', null);

        // Reorder
        $this->putJson('/api/admin/categories/reorder', [
            'category_ids' => [$second->id, $createdId, $first->id, $empty->id],
        ])->assertOk()
            ->assertJsonPath('data.categories.0.id', $second->id)
            ->assertJsonPath('data.categories.1.id', $createdId)
            ->assertJsonPath('data.categories.2.id', $first->id);

        // Delete empty category
        $this->deleteJson("/api/admin/categories/{$empty->id}")
            ->assertOk()
            ->assertJsonPath('data.moved_products_count', 0);
        $this->assertDatabaseMissing('categories', ['id' => $empty->id]);

        // Delete non-empty category moving its products to another category
        $this->deleteJson("/api/admin/categories/{$first->id}", [
            'target_category_id' => $second->id,
        ])->assertOk()
            ->assertJsonPath('data.moved_products_count', 1)
            ->assertJsonPath('data.target_category_id', $second->id);

        $this->assertDatabaseMissing('categories', ['id' => $first->id]);
        $this->assertSame($second->id, $productInFirst->fresh()->category_id);

        // Delete category with default target (null => «غير مصنف»), never deleting products
        $this->deleteJson("/api/admin/categories/{$second->id}")
            ->assertOk()
            ->assertJsonPath('data.moved_products_count', 1)
            ->assertJsonPath('data.target_category_id', null);

        $this->assertDatabaseHas('products', ['id' => $productInFirst->id, 'category_id' => null]);

        // Update product to a catalog-wide category and clear back to null
        $this->putJson("/api/admin/products/{$productInFirst->id}", [
            'category_id' => $createdId,
        ])->assertOk();
        $this->assertSame($createdId, $productInFirst->fresh()->category_id);

        $this->putJson("/api/admin/products/{$productInFirst->id}", [
            'category_id' => null,
        ])->assertOk();
        $this->assertNull($productInFirst->fresh()->category_id);

        // Store manager cannot access Admin categories routes
        $this->signInPortal($branchManager);
        $this->getJson('/api/admin/categories')->assertForbidden();
        $this->postJson('/api/admin/categories', ['name' => 'محاولة'])->assertForbidden();
    }

    public function test_inactive_categories_can_be_created_renamed_and_reactivated_in_order(): void
    {
        $this->signInPortal($this->createAdmin());
        $created = $this->postJson('/api/admin/categories', [
            'name' => 'نحاسيات', 'name_en' => 'Copperware', 'is_active' => false,
        ])->assertCreated()->assertJsonPath('data.category.is_active', false);
        $id = $created->json('data.category.id');
        $this->postJson('/api/admin/categories', ['name' => 'زجاجيات'])->assertCreated();
        $this->postJson('/api/admin/categories', ['name' => 'فضيات', 'is_active' => 'invalid'])
            ->assertUnprocessable()->assertJsonValidationErrors('is_active');
        $this->postJson('/api/admin/categories', ['name' => 'فضيات', 'name_en' => 'Copperware'])
            ->assertUnprocessable()->assertJsonValidationErrors('name_en');
        $this->putJson("/api/admin/categories/{$id}", ['name' => 'نحاس دمشقي', 'name_en' => 'Copperware'])
            ->assertOk()->assertJsonPath('data.category.is_active', false);
        $this->getJson('/api/admin/categories')->assertOk()
            ->assertJsonPath('data.categories.0.is_active', false)
            ->assertJsonPath('data.categories.1.is_active', true);
        $this->getJson('/api/customers/categories')->assertOk()
            ->assertJsonCount(1, 'data.categories')->assertJsonPath('data.categories.0.name', 'زجاجيات');
        $this->putJson("/api/admin/categories/{$id}", ['name' => 'نحاس دمشقي', 'is_active' => true])
            ->assertOk()->assertJsonPath('data.category.is_active', true)
            ->assertJsonPath('data.category.name_en', 'Copperware');
        $this->getJson('/api/customers/categories')->assertOk()
            ->assertJsonCount(2, 'data.categories')->assertJsonPath('data.categories.0.id', $id);
    }

    public function test_disabling_a_category_keeps_its_products_visible_and_available(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Copper Tray', amount: 5, categoryName: 'نحاسيات');
        $this->signInPortal($this->createAdmin());
        $this->putJson("/api/admin/categories/{$product->category_id}", [
            'name' => 'نحاسيات', 'is_active' => false,
        ])->assertOk()->assertJsonPath('data.category.is_active', false)
            ->assertJsonPath('data.category.products_count', 1);
        $this->getJson('/api/customers/categories')->assertOk()->assertJsonCount(0, 'data.categories');
        foreach (['products', 'search', 'search?q=Tray'] as $path) {
            $this->getJson('/api/customers/'.$path)->assertOk()
                ->assertJsonPath('data.products.0.id', $product->id)
                ->assertJsonPath('data.products.0.amount', 5);
        }
        $this->postJson('/api/customers/products/details', ['product_id' => $product->id])
            ->assertOk()->assertJsonPath('data.product.id', $product->id)
            ->assertJsonPath('data.product.amount', 5);
    }

    public function test_both_manager_pickers_include_inactive_categories_in_saved_order(): void
    {
        [$branch] = $this->createStoreManagerWithStore();
        $online = User::factory()->create(['type' => 'online-manager', 'status' => 'active', 'password' => 'password123']);
        $profile = StoreManager::create(['user_id' => $online->id, 'status' => 'active']);
        Store::where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);
        Category::create(['name' => 'زجاجيات', 'position' => 2]);
        $inactive = Category::create(['name' => 'نحاسيات', 'name_en' => 'Copperware', 'position' => 1, 'is_active' => false]);

        foreach ([$branch, $online] as $user) {
            $this->signInPortal($user);
            $this->getJson("/api/{$user->type}/products")->assertOk()
                ->assertJsonCount(2, 'data.categories')
                ->assertJsonPath('data.categories.0.id', $inactive->id)
                ->assertJsonPath('data.categories.0.name_en', 'Copperware')
                ->assertJsonPath('data.categories.0.is_active', false)
                ->assertJsonPath('data.categories.1.is_active', true);
        }
    }

    public function test_e2e_categories_seeder_populates_arabic_empty_and_uncategorized_states(): void
    {
        $admin = $this->createAdmin();
        $this->seed(E2ECategoriesSeeder::class);

        $this->signInPortal($admin);
        $response = $this->getJson('/api/admin/categories')->assertOk();

        $categories = collect($response->json('data.categories'));
        $this->assertGreaterThanOrEqual(6, $categories->count());
        $this->assertSame('شناتي جلد', $categories->first()['name']);
        $this->assertCount(1, $categories->whereStrict('is_active', false));
        $this->assertTrue($categories->contains(fn (array $cat): bool => $cat['products_count'] === 0));
        $this->assertTrue($categories->contains(fn (array $cat): bool => $cat['products_count'] > 0));
        $this->assertGreaterThanOrEqual(2, $response->json('data.uncategorized_count'));
    }
}

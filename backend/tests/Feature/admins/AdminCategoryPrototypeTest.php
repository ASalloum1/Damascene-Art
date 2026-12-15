<?php

namespace Tests\Feature\admins;

use App\Models\Category;
use App\Models\Product;
use Database\Seeders\PrototypeCategoriesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class AdminCategoryPrototypeTest extends TestCase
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

    public function test_prototype_categories_seeder_populates_arabic_empty_and_uncategorized_states(): void
    {
        $admin = $this->createAdmin();
        $this->seed(PrototypeCategoriesSeeder::class);

        $this->signInPortal($admin);
        $response = $this->getJson('/api/admin/categories')->assertOk();

        $categories = collect($response->json('data.categories'));
        $this->assertGreaterThanOrEqual(6, $categories->count());
        $this->assertSame('شناتي جلد', $categories->first()['name']);
        $this->assertTrue($categories->contains(fn (array $cat): bool => $cat['products_count'] === 0));
        $this->assertTrue($categories->contains(fn (array $cat): bool => $cat['products_count'] > 0));
        $this->assertGreaterThanOrEqual(2, $response->json('data.uncategorized_count'));
    }
}

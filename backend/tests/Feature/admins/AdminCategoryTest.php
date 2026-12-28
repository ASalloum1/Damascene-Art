<?php

namespace Tests\Feature\admins;

use App\Jobs\SyncProductSearch;
use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\PointOfSaleService;
use App\Services\customers\ProductService;
use App\Services\online\OnlineInventoryService;
use Database\Seeders\E2ECategoriesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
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

    public function test_category_names_are_validated_with_messages_the_page_can_explain(): void
    {
        $this->signInPortal($this->createAdmin());
        $existing = Category::create(['name' => 'نحاسيات', 'name_en' => 'Copperware', 'position' => 1]);

        foreach ([[], ['name' => ''], ['name' => '   ']] as $payload) {
            $this->postJson('/api/admin/categories', $payload)->assertUnprocessable()->assertJsonValidationErrors('name');
        }
        $this->postJson('/api/admin/categories', ['name' => 'ن'])
            ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'at least 2']);
        $this->postJson('/api/admin/categories', ['name' => str_repeat('ن', 101)])
            ->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->postJson('/api/admin/categories', ['name' => 'فضيات', 'name_en' => str_repeat('a', 101)])
            ->assertUnprocessable()->assertJsonValidationErrors('name_en');
        // Duplicates name the field as taken, which the page shows as «يوجد تصنيف بهذا الاسم مسبقاً».
        $this->postJson('/api/admin/categories', ['name' => 'نحاسيات'])
            ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'taken']);
        $this->postJson('/api/admin/categories', ['name' => 'فضيات', 'name_en' => 'Copperware'])
            ->assertUnprocessable()->assertJsonValidationErrors(['name_en' => 'taken']);
        // «غير مصنف» is the fixed bucket for products without a category, never a stored category.
        foreach ([['name' => 'غير مصنف'], ['name' => 'فضيات', 'name_en' => 'uncategorized']] as $payload) {
            $this->postJson('/api/admin/categories', $payload)
                ->assertUnprocessable()->assertJsonValidationErrors([array_key_last($payload) => 'reserved']);
        }
        $this->putJson("/api/admin/categories/{$existing->id}", ['name' => 'غير مصنف'])
            ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'reserved']);
        // The page picks its message by a stable code, not by the English text.
        $this->postJson('/api/admin/categories', ['name' => 'نحاسيات', 'name_en' => 'Uncategorized'])
            ->assertUnprocessable()
            ->assertJsonPath('codes.name', 'category_name_taken')
            ->assertJsonPath('codes.name_en', 'category_name_reserved');
        $this->postJson('/api/admin/categories', ['name' => 'ن'])->assertUnprocessable()->assertJsonMissingPath('codes.name');

        $this->postJson('/api/admin/categories', ['name' => str_repeat('ن', 100)])->assertCreated()
            ->assertJsonPath('data.category.name_en', null);
        $this->putJson("/api/admin/categories/{$existing->id}", ['name' => 'نحاسيات', 'name_en' => 'Copperware'])->assertOk();
        $this->assertSame(2, Category::count());
    }

    public function test_product_forms_create_a_category_by_name_with_the_category_page_rules(): void
    {
        $this->signInPortal($this->createAdmin());
        $copper = Category::create(['name' => 'نحاسيات', 'position' => 4]);

        // A name the category page refuses is refused here too, and no category is created.
        foreach (['غير مصنف', 'Uncategorized', 'ن', str_repeat('ن', 101)] as $name) {
            $this->postJson('/api/admin/products', ['name' => 'صينية', 'category_name' => $name, 'price' => 10])
                ->assertUnprocessable()->assertJsonValidationErrors('category_name');
        }
        $this->postJson('/api/admin/products', ['name' => 'صينية', 'category_name' => 'غير مصنف', 'price' => 10])
            ->assertJsonPath('codes.category_name', 'category_name_reserved');
        $product = Product::create(['name' => 'إبريق', 'new_price' => 10, 'amount' => 1]);
        $this->putJson("/api/admin/products/{$product->id}", ['category_name' => 'غير مصنف'])
            ->assertUnprocessable()->assertJsonValidationErrors('category_name');
        $this->assertSame(1, Category::count());

        // An existing name is reused; a new one goes last, as the category page adds it.
        $this->postJson('/api/admin/products', ['name' => 'صينية', 'category_name' => 'نحاسيات', 'price' => 10])
            ->assertCreated()->assertJsonPath('data.product.category.id', $copper->id);
        $this->putJson("/api/admin/products/{$product->id}", ['category_name' => 'زجاجيات'])
            ->assertOk()->assertJsonPath('data.product.category.name', 'زجاجيات');
        $this->assertSame(5, Category::query()->where('name', 'زجاجيات')->value('position'));
        $this->assertSame(2, Category::count());
    }

    public function test_a_failed_category_write_logs_the_function_and_the_category_id(): void
    {
        $this->signInPortal($this->createAdmin());
        $category = Category::create(['name' => 'نحاسيات', 'position' => 1]);
        Log::spy();
        Category::saving(fn () => throw new \RuntimeException('write failed'));
        Category::deleting(fn () => throw new \RuntimeException('delete failed'));

        $this->putJson("/api/admin/categories/{$category->id}", ['name' => 'زجاجيات'])->assertServerError();
        $this->deleteJson("/api/admin/categories/{$category->id}")->assertServerError();

        foreach (['CategoryController.update', 'CategoryController.destroy'] as $operation) {
            Log::shouldHaveReceived('error')->withArgs(fn (string $message, array $context): bool => $message === $operation
                && $context['category_id'] === $category->id
                && $context['exception_class'] === \RuntimeException::class)->once();
        }
    }

    public function test_reorder_saves_the_whole_order_or_nothing(): void
    {
        $this->signInPortal($this->createAdmin());
        $ids = collect(['نحاسيات', 'زجاجيات', 'فضيات'])
            ->map(fn (string $name, int $index) => Category::create(['name' => $name, 'position' => $index + 1])->id)
            ->all();
        [$copper, $glass, $silver] = $ids;

        foreach ([
            [$silver, $copper],
            [$silver, $copper, $copper, $glass],
            [$silver, $copper, $glass, $glass + 100],
            [],
        ] as $order) {
            $this->putJson('/api/admin/categories/reorder', ['category_ids' => $order])->assertUnprocessable();
        }
        // A list from a stale page, a deleted category included, has one code the page can explain.
        foreach ([[$silver, $copper], [$silver, $copper, $glass + 100], [$silver, $copper, $copper]] as $order) {
            $this->putJson('/api/admin/categories/reorder', ['category_ids' => $order])
                ->assertUnprocessable()->assertJsonPath('codes.category_ids', 'category_order_stale');
        }
        $this->assertSame($ids, Category::orderBy('position')->pluck('id')->all());

        $this->putJson('/api/admin/categories/reorder', ['category_ids' => [$silver, $copper, $glass]])
            ->assertOk()
            ->assertJsonPath('data.categories.0.id', $silver)
            ->assertJsonPath('data.categories.0.position', 1)
            ->assertJsonPath('data.categories.2.id', $glass)
            ->assertJsonPath('data.categories.2.position', 3);
    }

    public function test_delete_moves_products_only_to_another_existing_category(): void
    {
        $this->signInPortal($this->createAdmin());
        $category = Category::create(['name' => 'نحاسيات', 'position' => 1]);
        $product = Product::create([
            'category_id' => $category->id, 'name' => 'صينية نحاس',
            'old_price' => 50, 'new_price' => 40, 'amount' => 3, 'status' => 'active',
        ]);

        foreach ([$category->id, $category->id + 100] as $target) {
            $this->deleteJson("/api/admin/categories/{$category->id}", ['target_category_id' => $target])
                ->assertUnprocessable()->assertJsonValidationErrors('target_category_id');
        }
        $this->assertDatabaseHas('categories', ['id' => $category->id]);
        $this->assertSame($category->id, $product->fresh()->category_id);
    }

    public function test_inactive_categories_can_be_created_renamed_and_reactivated_in_order(): void
    {
        $this->signInPortal($this->createAdmin());
        $created = $this->postJson('/api/admin/categories', [
            'name' => 'نحاسيات', 'name_en' => 'Copperware', 'is_active' => false,
        ])->assertCreated()->assertJsonPath('data.category.is_active', false);
        $id = $created->json('data.category.id');
        $glassId = $this->postJson('/api/admin/categories', ['name' => 'زجاجيات'])->assertCreated()->json('data.category.id');
        // Customers see a category only while it holds a product they can see.
        foreach ([$id => 'صينية نحاس', $glassId => 'فانوس زجاجي'] as $categoryId => $productName) {
            Product::create([
                'category_id' => $categoryId, 'name' => $productName,
                'old_price' => 50, 'new_price' => 40, 'amount' => 3, 'status' => 'active',
            ]);
        }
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

    public function test_category_visibility_controls_the_storefront_but_not_branch_pos(): void
    {
        $admin = $this->createAdmin();
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Copper Tray', amount: 5, categoryName: 'نحاسيات');
        $uncategorized = $product->replicate();
        $uncategorized->fill(['category_id' => null, 'name' => 'Silver Tray'])->save();
        $this->signInPortal($admin);
        $this->putJson("/api/admin/categories/{$product->category_id}", [
            'name' => 'نحاسيات', 'is_active' => false,
        ])->assertOk()->assertJsonPath('data.category.is_active', false)
            ->assertJsonPath('data.category.products_count', 1);
        $this->getJson('/api/customers/categories')->assertOk()->assertJsonCount(0, 'data.categories');
        foreach (['products', 'search', 'search?q=Tray'] as $path) {
            $this->getJson('/api/customers/'.$path)->assertOk()
                ->assertJsonCount(1, 'data.products')
                ->assertJsonPath('data.products.0.id', $uncategorized->id);
        }
        $this->getJson("/api/customers/search?category_id={$product->category_id}")
            ->assertOk()->assertJsonCount(0, 'data.products');
        $this->postJson('/api/customers/products/details', ['product_id' => $product->id])->assertNotFound();
        $this->getJson("/api/customers/products/{$product->id}/similar")->assertNotFound();
        $this->getJson("/api/customers/products/{$uncategorized->id}/similar")
            ->assertOk()->assertJsonCount(0, 'data.products');
        // Visual search resolves image hits through this same catalog lookup.
        $hits = app(ProductService::class)->findProductsByIds([$product->id, $uncategorized->id]);
        $this->assertSame([$uncategorized->id], $hits->modelKeys());

        $balance = StoreStockBalance::create([
            'product_id' => $product->id, 'store_id' => $store->id, 'quantity' => 2,
        ]);
        $this->signInPortal($manager);
        $this->getJson('/api/store-manager/pos/products?search=Copper')
            ->assertOk()->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonPath('data.products.0.available_quantity', 2);
        app(PointOfSaleService::class)->confirmSale($store, $manager, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ]);
        $this->assertSame(1, (int) $balance->fresh()->quantity);

        $this->signInPortal($admin);
        $this->putJson("/api/admin/categories/{$product->category_id}", [
            'name' => 'نحاسيات', 'is_active' => true,
        ])->assertOk();
        $this->getJson('/api/customers/products')->assertOk()->assertJsonPath('data.products.0.id', $product->id);
        $this->postJson('/api/customers/products/details', ['product_id' => $product->id])
            ->assertOk()->assertJsonPath('data.product.id', $product->id);
    }

    public function test_inactive_category_links_and_filters_behave_like_missing_categories(): void
    {
        $category = Category::create(['name' => 'نحاسيات', 'is_active' => false]);
        foreach ([$category->id, $category->id + 1] as $id) {
            $this->getJson("/api/customers/categories/{$id}/products")->assertNotFound();
            $this->postJson('/api/customers/products/by-category', ['category_id' => $id])
                ->assertUnprocessable()->assertJsonValidationErrors('category_id');
        }
        $category->update(['is_active' => true]);
        $this->getJson("/api/customers/categories/{$category->id}/products")->assertOk();
        $this->postJson('/api/customers/products/by-category', ['category_id' => $category->id])->assertOk();
    }

    public function test_the_staff_list_says_what_customers_find_in_each_category(): void
    {
        $this->signInPortal($this->createAdmin());
        $copper = Category::create(['name' => 'نحاسيات', 'position' => 1]);
        $glass = Category::create(['name' => 'زجاجيات', 'position' => 2, 'is_active' => false]);
        $product = fn (?Category $category, array $values = []): Product => Product::create($values + [
            'category_id' => $category?->id, 'name' => 'صينية', 'old_price' => 50, 'new_price' => 40, 'amount' => 3, 'status' => 'active',
        ]);
        $product($copper, ['image' => 'products/tray.jpg']);
        $product($copper, ['amount' => 0]);
        $product($copper, ['online_hidden' => true]);
        $product($glass);
        $product(null);

        $this->getJson('/api/admin/categories')->assertOk()
            ->assertJsonPath('data.categories.0.products_count', 3)
            ->assertJsonPath('data.categories.0.shop_products_count', 1)
            ->assertJsonPath('data.categories.0.preview_products.0.image', 'products/tray.jpg')
            ->assertJsonPath('data.categories.1.products_count', 1)
            ->assertJsonPath('data.categories.1.shop_products_count', 0)
            ->assertJsonPath('data.uncategorized_shop_count', 1);

        // The switch answers with the count after it, so the page can say what customers find now.
        $this->putJson("/api/admin/categories/{$copper->id}", ['name' => 'نحاسيات', 'is_active' => false])
            ->assertOk()->assertJsonPath('data.category.shop_products_count', 0);
        $this->putJson("/api/admin/categories/{$copper->id}", ['name' => 'نحاسيات', 'is_active' => true])
            ->assertOk()->assertJsonPath('data.category.shop_products_count', 1);

        // Products moved into a hidden category leave the shop. The delete window says it.
        $hidden = Category::create(['name' => 'فضيات', 'position' => 2, 'is_active' => false]);
        $this->deleteJson("/api/admin/categories/{$copper->id}", ['target_category_id' => $hidden->id])->assertOk()->assertJsonPath('data.products_stay_hidden', false);
        $this->getJson('/api/customers/search')->assertOk()->assertJsonCount(1, 'data.products');
    }

    /** Deleting a hidden category never puts its products back in the shop, wherever they move (owner, 2026-12-27). */
    #[TestWith([false, null])]
    #[TestWith([false, true])]
    #[TestWith([false, false])]
    #[TestWith([true, null])]
    #[TestWith([true, true])]
    public function test_the_products_of_a_deleted_category_stay_as_customers_saw_them(bool $shown, ?bool $targetShown): void
    {
        $target = $targetShown === null ? null : Category::create(['name' => 'فضيات', 'position' => 9, 'is_active' => $targetShown]);
        [$seller, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, amount: 5);
        foreach ([$store->id, Store::where('system_key', 'online-store')->value('id')] as $place) {
            StoreStockBalance::create(['product_id' => $product->id, 'store_id' => $place, 'quantity' => 2]);
        }
        $other = Product::create(['name' => 'فانوس', 'old_price' => 50, 'new_price' => 40, 'amount' => 3, 'status' => 'active', 'online_hidden' => true]);
        $product->category->update(['is_active' => $shown]);
        $this->signInPortal($this->createAdmin());
        config(['product_search.url' => 'http://search.internal', 'product_search.key' => str_repeat('k', 32)]);
        Queue::fake([SyncProductSearch::class]);

        $this->deleteJson("/api/admin/categories/{$product->category_id}", ['target_category_id' => $target?->id])->assertOk()
            ->assertJsonPath('data.moved_products_count', 1)->assertJsonPath('data.products_stay_hidden', ! $shown);

        $this->assertSame([$target?->id, ! $shown], [$product->fresh()->category_id, $product->fresh()->online_hidden]);
        $this->assertTrue($other->fresh()->online_hidden);
        Queue::assertPushed(SyncProductSearch::class);
        config(['product_search.url' => '']);
        // A hidden target that is shown later does not bring them back by surprise.
        $target?->update(['is_active' => true]);
        $this->getJson('/api/customers/search')->assertOk()->assertJsonCount($shown ? 1 : 0, 'data.products');

        // The till sells it either way, and one press on the products page shows it again.
        $this->signInPortal($seller);
        $till = ['tab_id' => (string) Str::uuid()];
        $this->postJson('/api/store-manager/pos/draft/lease', $till)->assertOk();
        $till['revision'] = $this->putJson('/api/store-manager/pos/draft/line', $till + ['revision' => 0, 'product_id' => $product->id, 'quantity' => 1])->assertOk()->json('revision');
        $this->postJson('/api/store-manager/pos/draft/review', $till)->assertOk();
        $this->postJson('/api/store-manager/pos/draft/sale', $till + [
            'confirmation_key' => (string) Str::uuid(), 'prices' => [['product_id' => $product->id, 'unit_price' => number_format($product->new_price, 2, '.', '')]],
        ])->assertCreated();
        $this->signInPortal($this->createAdmin('second@example.com'));
        $this->putJson("/api/admin/products/{$product->id}/online-visibility", ['visible' => true])->assertOk();
        $this->getJson('/api/customers/search')->assertOk()->assertJsonCount(1, 'data.products');
    }

    public static function onlineVisibilityChanges(): array
    {
        return [
            'inactive category' => [true],
            'individually hidden product' => [false],
        ];
    }

    #[DataProvider('onlineVisibilityChanges')]
    public function test_hiding_a_product_hides_saved_items_and_blocks_checkout_until_reactivated(bool $byCategory): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        [$user] = $this->createCustomer();
        $product = $this->createLegacyProduct($store, amount: 5);
        $item = ['product_id' => $product->id];
        $this->signInPortal($user);
        $this->postJson('/api/customers/wish-lists', $item)->assertCreated();
        $line = $this->postJson('/api/customers/product-carts', $item + ['count' => 1])
            ->assertCreated()->json('data.product_cart.id');

        $visibility = $byCategory ? $product->category : $product;
        $visibility->update($byCategory ? ['is_active' => false] : ['online_hidden' => true]);
        $this->getJson('/api/customers/wish-lists')->assertOk()->assertJsonCount(0, 'data.wish_lists');
        $this->getJson('/api/customers/account')->assertOk()->assertJsonPath('data.stats.wish_list_count', 0);
        $this->postJson('/api/customers/wish-lists', $item)->assertNotFound();
        $this->postJson('/api/customers/product-carts', $item + ['count' => 1])->assertNotFound();
        $this->postJson('/api/customers/product-carts/plus-one', ['product_cart_id' => $line])->assertNotFound();
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonMissingPath('data.product_carts.0.available_quantity')->assertJsonPath('data.product_carts.0.in_stock', false)
            ->assertJsonPath('data.product_carts.0.customer_visible', false);
        $this->assertSame(0, app(OnlineInventoryService::class)->customerAvailability([$product->fresh()])[$product->id]);
        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555',
            'country' => 'SY', 'street' => 'Bab Touma Street', 'city' => 'Damascus', 'zip_code' => '10011',
            'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
            'price_review_token' => $summary->json('data.price_review_token'),
        ])->assertConflict()->assertJsonPath('data.unavailable_items.0.product_id', $product->id)
            ->assertJsonMissingPath('data.unavailable_items.0.available_quantity');
        $this->assertDatabaseMissing('order_item_allocations', $item);
        $this->assertSame(5, (int) $product->fresh()->amount);

        $visibility->update($byCategory ? ['is_active' => true] : ['online_hidden' => false]);
        $this->getJson('/api/customers/wish-lists')->assertOk()->assertJsonCount(1, 'data.wish_lists');
        $this->getJson('/api/customers/account')->assertOk()->assertJsonPath('data.stats.wish_list_count', 1);
        $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonMissingPath('data.product_carts.0.available_quantity')->assertJsonPath('data.product_carts.0.in_stock', true)
            ->assertJsonPath('data.product_carts.0.customer_visible', true);
        $this->assertSame(5, app(OnlineInventoryService::class)->customerAvailability([$product->fresh()])[$product->id]);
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
        Storage::fake('public');
        // The Admin stack seeds the demo catalog first, then these categories.
        $this->seed();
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

        // An uncategorized product sits in a branch's stock (#328).
        $this->assertTrue(StoreStockBalance::query()
            ->where('quantity', '>', 0)
            ->whereHas('store', fn ($store) => $store->where('kind', 'physical'))
            ->whereHas('product', fn ($product) => $product->whereNull('category_id'))
            ->exists());
    }
}

<?php

namespace Tests\Feature\categories;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #325: the product forms' searchable category picker. Staff pick from the staff list (inactive
 * categories included) or leave the product «غير مصنف»; the choice is saved on the product.
 */
class ProductCategoryPickerTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    public function test_the_online_manager_picks_from_the_staff_list_with_inactive_categories(): void
    {
        Category::query()->create(['name' => 'نحاسيات', 'position' => 1]);
        $inactive = Category::query()->create(['name' => 'أقمشة', 'is_active' => false, 'position' => 2]);
        $this->signInPortal($this->createOnlineManager());

        $categories = collect($this->getJson('/api/online-manager/products')->assertOk()->json('data.categories'));

        $this->assertSame(['نحاسيات', 'أقمشة'], $categories->pluck('name')->all());
        $this->assertFalse($categories->firstWhere('id', $inactive->id)['is_active']);
    }

    public function test_the_online_manager_direct_add_saves_the_chosen_category_and_the_catalog_shows_it(): void
    {
        Storage::fake('public');
        $category = Category::query()->create(['name' => 'نحاسيات', 'position' => 1]);
        $this->signInPortal($this->createOnlineManager());

        $this->onlineDirectAdd('Copper lantern', ['category_id' => $category->id])->assertCreated();

        $product = Product::query()->where('name', 'Copper lantern')->sole();
        $this->assertSame($category->id, $product->category_id);
        $row = collect($this->getJson('/api/online-manager/products')->assertOk()->json('data.products'))->firstWhere('id', $product->id);
        $this->assertSame('نحاسيات', $row['category']);
    }

    public function test_the_online_manager_direct_add_accepts_an_inactive_category(): void
    {
        Storage::fake('public');
        $inactive = Category::query()->create(['name' => 'أقمشة', 'is_active' => false, 'position' => 1]);
        $this->signInPortal($this->createOnlineManager());

        $this->onlineDirectAdd('Silk scarf', ['category_id' => $inactive->id])->assertCreated();

        $this->assertSame($inactive->id, Product::query()->where('name', 'Silk scarf')->value('category_id'));
    }

    public function test_the_online_manager_direct_add_without_a_category_leaves_the_product_uncategorized(): void
    {
        Storage::fake('public');
        $this->signInPortal($this->createOnlineManager());

        $this->onlineDirectAdd('Plain tray', ['category_id' => ''])->assertCreated();

        $this->assertNull(Product::query()->where('name', 'Plain tray')->value('category_id'));
    }

    public function test_the_online_manager_direct_add_refuses_an_unknown_category_or_a_category_on_a_batch(): void
    {
        Storage::fake('public');
        $category = Category::query()->create(['name' => 'نحاسيات', 'position' => 1]);
        $existing = $this->createProduct($this->createStoreManagerWithStore()[2], 'Existing card');
        $this->signInPortal($this->createOnlineManager());

        $this->onlineDirectAdd('Ghost card', ['category_id' => $category->id + 100])
            ->assertUnprocessable()->assertJsonValidationErrors('category_id');
        $this->post('/api/online-manager/product-requests/direct-add', [
            'product_id' => $existing->id,
            'quantity' => 1,
            'category_id' => $category->id,
        ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('category_id');

        $this->assertNull(Product::query()->where('name', 'Ghost card')->first());
        $this->assertNotSame($category->id, $existing->fresh()->category_id);
    }

    public function test_the_admin_direct_add_saves_a_category_an_inactive_one_or_none(): void
    {
        Storage::fake('public');
        $category = Category::query()->create(['name' => 'نحاسيات', 'position' => 1]);
        $inactive = Category::query()->create(['name' => 'أقمشة', 'is_active' => false, 'position' => 2]);
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $this->signInPortal($this->createAdmin());
        $add = fn (string $name, array $fields) => $this->post('/api/admin/product-requests/direct-add', [
            'store_id' => $warehouse->id,
            'name' => $name,
            'details' => 'Brass, 18 cm',
            'price' => 120,
            'quantity' => 2,
            'images' => [$this->photo()],
        ] + $fields, ['Accept' => 'application/json'])->assertCreated();

        $add('Admin copper', ['category_id' => $category->id]);
        $add('Admin silk', ['category_id' => $inactive->id]);
        $add('Admin plain', []);

        $catalog = collect($this->getJson('/api/admin/products')->assertOk()->json('data.products'))->keyBy('name');
        $this->assertSame(['id' => $category->id, 'name' => 'نحاسيات', 'name_en' => null], $catalog['Admin copper']['category']);
        $this->assertSame($inactive->id, $catalog['Admin silk']['category']['id']);
        $this->assertNull($catalog['Admin plain']['category']);
    }

    public function test_the_admin_card_update_changes_or_clears_the_category_with_an_empty_value(): void
    {
        $category = Category::query()->create(['name' => 'نحاسيات', 'position' => 1]);
        $inactive = Category::query()->create(['name' => 'أقمشة', 'is_active' => false, 'position' => 2]);
        $product = $this->createProduct($this->createStoreManagerWithStore()[2], 'Card to recategorize');
        $this->signInPortal($this->createAdmin());

        $this->putJson('/api/admin/products/'.$product->id, ['category_id' => $inactive->id])
            ->assertOk()->assertJsonPath('data.product.category.id', $inactive->id);
        $this->putJson('/api/admin/products/'.$product->id, ['category_id' => $category->id])
            ->assertOk()->assertJsonPath('data.product.category.name', 'نحاسيات');
        // A form's empty picker value («غير مصنف») clears it.
        $this->put('/api/admin/products/'.$product->id, ['category_id' => ''], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.product.category', null);

        $this->assertNull($product->fresh()->category_id);
    }

    public function test_the_online_manager_card_update_changes_or_clears_the_category_with_an_empty_value(): void
    {
        $category = Category::query()->create(['name' => 'نحاسيات', 'position' => 1]);
        $inactive = Category::query()->create(['name' => 'أقمشة', 'is_active' => false, 'position' => 2]);
        $product = $this->createProduct($this->createStoreManagerWithStore()[2], 'Online card to recategorize');
        $this->signInPortal($this->createOnlineManager());
        $listed = fn (): array => collect($this->getJson('/api/online-manager/products')->assertOk()->json('data.products'))
            ->firstWhere('id', $product->id);

        // The edit form opens on the card's current category, so the list carries its id.
        $this->assertSame($product->category_id, $listed()['category_id']);

        $this->putJson('/api/online-manager/products/'.$product->id, ['category_id' => $inactive->id])->assertOk();
        $this->assertSame($inactive->id, $product->fresh()->category_id);
        $this->putJson('/api/online-manager/products/'.$product->id, ['name' => 'Online card', 'category_id' => $category->id])->assertOk();
        $this->assertSame($category->id, $product->fresh()->category_id);
        $this->assertSame(['category' => 'نحاسيات', 'category_id' => $category->id], array_intersect_key($listed(), array_flip(['category', 'category_id'])));
        // An update without the key keeps the category.
        $this->putJson('/api/online-manager/products/'.$product->id, ['price' => 90])->assertOk();
        $this->assertSame($category->id, $product->fresh()->category_id);
        // «غير مصنف» clears it.
        $this->putJson('/api/online-manager/products/'.$product->id, ['category_id' => null])->assertOk();
        $this->assertNull($product->fresh()->category_id);
        $this->assertNull($listed()['category_id']);

        $this->putJson('/api/online-manager/products/'.$product->id, ['category_id' => 999999])
            ->assertUnprocessable()->assertJsonValidationErrors('category_id');
    }

    /** @param array<string, mixed> $fields */
    private function onlineDirectAdd(string $name, array $fields): TestResponse
    {
        return $this->post('/api/online-manager/product-requests/direct-add', [
            'name' => $name,
            'details' => 'Brass, 18 cm',
            'price' => 120,
            'quantity' => 2,
            'images' => [$this->photo()],
        ] + $fields, ['Accept' => 'application/json']);
    }

    private function photo(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('card.png', base64_decode(self::PNG_BASE64));
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-category-picker@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

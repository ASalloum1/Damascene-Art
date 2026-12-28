<?php

namespace Tests\Feature\admins;

use App\Models\Category;
use App\Models\OnlineProductSourcePreference;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class AdminOnlineVisibilityTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** #59 (comment 7133954258): the stores manager's Products tab carries the online-visibility actions. */
    public function test_stores_manager_reads_and_changes_online_visibility_like_the_online_manager(): void
    {
        $admin = $this->createAdmin();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Admin Visible Tray', amount: 0);

        $this->signInPortal($admin);
        $catalog = $this->getJson('/api/admin/online-catalog')->assertOk();
        $this->assertContains($branch->id, collect($catalog->json('data.sources'))->pluck('store_id'));
        $this->assertTrue($catalog->json('data.products.0.online_visible'));

        $this->putJson('/api/admin/online-sources/'.$branch->id.'/status', ['enabled' => true])->assertOk()->assertJsonPath('data.source.enabled', true);
        $this->putJson('/api/admin/products/'.$product->id.'/online-sources/'.$branch->id, ['visible' => true])->assertOk();
        $this->putJson('/api/admin/products/'.$product->id.'/online-visibility', ['visible' => false])->assertOk();
        $ids = collect($catalog->json('data.sources'))->pluck('store_id')->reverse()->values()->all();
        $this->putJson('/api/admin/online-sources/order', ['store_ids' => $ids])->assertOk();

        $this->assertTrue((bool) OnlineProductSourcePreference::query()->where('product_id', $product->id)->where('store_id', $branch->id)->value('visible'));
        $this->assertTrue((bool) Product::query()->whereKey($product->id)->value('online_hidden'));
        $this->assertSame($ids, collect($this->getJson('/api/admin/online-catalog')->json('data.sources'))->pluck('store_id')->all());

        $this->signInPortal($branchManager);
        $this->getJson('/api/admin/online-catalog')->assertForbidden();
        $this->putJson('/api/admin/products/'.$product->id.'/online-visibility', ['visible' => true])->assertForbidden();
    }

    public function test_stores_manager_edits_a_card_s_specifications(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Spec Tray', amount: 0);
        $this->signInPortal($this->createAdmin());

        $this->putJson('/api/admin/products/'.$product->id, ['name' => 'Spec Tray II', 'details' => 'Brass, 30 cm', 'price' => 99])
            ->assertOk()
            ->assertJsonPath('data.product.details', 'Brass, 30 cm');
        $this->assertSame('Brass, 30 cm', $product->fresh()->details);
    }

    public function test_admin_edits_a_card_with_catalog_wide_categories_and_never_a_store(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Warehouse tray', amount: 0);
        $catalogWide = Category::query()->create(['name' => 'صواني', 'name_en' => 'Trays']);
        $url = '/api/admin/products/'.$product->id;
        $this->signInPortal($this->createAdmin());

        // A product's location comes from its stock (ADR 0043): an edit cannot place it.
        $this->putJson($url, ['store_id' => $branch->id])->assertUnprocessable();

        $this->putJson($url, ['category_id' => $catalogWide->id])
            ->assertOk()
            ->assertJsonPath('data.product.category.id', $catalogWide->id)
            ->assertJsonMissingPath('data.product.store')
            ->assertJsonPath('data.product.status', 'active');

        $this->putJson($url, ['price' => 235])
            ->assertOk()
            ->assertJsonPath('data.product.price', 235)
            ->assertJsonPath('data.product.category.id', $catalogWide->id)
            ->assertJsonPath('data.product.status', 'active');

        $this->putJson($url, ['category_name' => 'صواني'])->assertOk()->assertJsonPath('data.product.category.id', $catalogWide->id);
        $this->putJson($url, ['category_name' => 'No store'])->assertOk()->assertJsonPath('data.product.category.name', 'No store');

        $this->putJson($url, ['category_id' => null])->assertOk()->assertJsonPath('data.product.category', null);
        $this->assertSame(1, StoreStockBalance::query()->where('product_id', $product->id)->count());
    }

    public function test_creating_a_card_cannot_place_stock_where_admin_direct_add_is_unavailable(): void
    {
        $this->signInPortal($this->createAdmin());
        $disabled = Store::create(['name' => 'Paused', 'status' => 'disabled']);
        $closed = Store::create(['name' => 'Closed', 'status' => 'closed']);
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $card = ['name' => 'Brass bowl', 'category_name' => 'New brass', 'price' => 20, 'quantity' => 3];
        foreach ([$disabled, $closed, $online] as $location) {
            $this->postJson('/api/admin/products', $card + ['store_id' => $location->id])
                ->assertUnprocessable()->assertJsonValidationErrors('store_id');
            $this->assertDatabaseMissing('products', ['name' => $card['name']]);
            $this->assertDatabaseMissing('categories', ['name' => $card['category_name']]);
            $this->assertDatabaseMissing('store_stock_balances', ['store_id' => $location->id]);
        }

        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $this->postJson('/api/admin/products', $card + ['store_id' => $warehouse->id])->assertCreated();
        $this->assertDatabaseHas('store_stock_balances', ['store_id' => $warehouse->id, 'quantity' => 3]);
    }

    public function test_admin_creates_a_product_without_inferring_a_location_from_its_category(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $linked = Category::query()->create(['name' => 'Old Branch Category']);
        $this->signInPortal($this->createAdmin());

        $legacyId = $this->postJson('/api/admin/products', ['name' => 'Legacy Bowl', 'category_id' => $linked->id, 'price' => 20, 'quantity' => 4])
            ->assertCreated()
            ->assertJsonPath('data.product.category.id', $linked->id)
            ->assertJsonMissingPath('data.product.store')
            ->json('data.product.id');
        $this->assertSame(4, (int) Product::query()->whereKey($legacyId)->value('amount'));
        $this->assertSame(0, StoreStockBalance::query()->where('product_id', $legacyId)->count());

        $placedId = $this->postJson('/api/admin/products', ['name' => 'Placed Bowl', 'store_id' => $branch->id, 'category_name' => 'Old Branch Category', 'price' => 20, 'quantity' => 3])
            ->assertCreated()
            ->assertJsonPath('data.product.category.id', $linked->id)
            ->json('data.product.id');
        $this->assertSame(0, (int) Product::query()->whereKey($placedId)->value('amount'));
        $this->assertSame(3, (int) StoreStockBalance::query()->where('product_id', $placedId)->where('store_id', $branch->id)->value('quantity'));

        $this->postJson('/api/admin/products', ['name' => 'Loose Bowl', 'price' => 20])
            ->assertCreated()
            ->assertJsonPath('data.product.category', null);
    }

    /** #59 (comment 7133833478): the online manager adds and edits catalog cards directly. */
    public function test_online_manager_edits_a_catalog_card_directly(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Online Edit Tray', amount: 0);
        $user = User::query()->create(['first_name' => 'Online', 'last_name' => 'Editor', 'email' => 'online-editor@example.com', 'password' => 'password123', 'type' => 'online-manager', 'status' => 'active']);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        $this->signInPortal($user);
        $this->putJson('/api/online-manager/products/'.$product->id, ['name' => 'Online Edit Tray II', 'details' => 'Hammered copper', 'price' => 150])
            ->assertOk()
            ->assertJsonPath('data.product.name', 'Online Edit Tray II');
        $fresh = $product->fresh();
        $this->assertSame(['Online Edit Tray II', 'Hammered copper', 150.0], [$fresh->name, $fresh->details, (float) $fresh->new_price]);
        $this->putJson('/api/online-manager/products/'.$product->id, ['price' => -1])->assertUnprocessable();

        $this->signInPortal($branchManager);
        $this->putJson('/api/online-manager/products/'.$product->id, ['name' => 'Nope'])->assertForbidden();
    }
}

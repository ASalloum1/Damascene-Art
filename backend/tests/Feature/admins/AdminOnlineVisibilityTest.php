<?php

namespace Tests\Feature\admins;

use App\Models\OnlineProductSourcePreference;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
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

    public function test_admin_can_edit_an_uncategorized_card_without_bypassing_store_rules(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Warehouse tray', amount: 0);
        $categoryId = $product->category_id;
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $url = '/api/admin/products/'.$product->id;
        $this->signInPortal($this->createAdmin());

        $this->putJson($url, ['store_id' => $warehouse->id, 'category_id' => $categoryId])->assertUnprocessable();
        $this->assertSame($categoryId, $product->fresh()->category_id);

        $product->forceFill(['category_id' => null])->save();
        $this->putJson($url, ['category_name' => 'No store'])->assertUnprocessable();
        $this->putJson($url, ['price' => 235])
            ->assertOk()
            ->assertJsonPath('data.product.price', 235)
            ->assertJsonPath('data.product.category', null)
            ->assertJsonPath('data.product.store', null)
            ->assertJsonPath('data.product.status', 'active');

        $this->putJson($url, ['store_id' => $branch->id, 'category_id' => $categoryId])->assertOk();
        $this->assertSame($categoryId, $product->fresh()->category_id);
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

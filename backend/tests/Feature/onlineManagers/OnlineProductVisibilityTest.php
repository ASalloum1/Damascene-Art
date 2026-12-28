<?php

namespace Tests\Feature\onlineManagers;

use App\Models\ProductImage;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class OnlineProductVisibilityTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** The products page reads a hidden card as hidden for the managers too, not as active (#404). */
    public function test_both_managers_are_told_that_a_card_is_hidden(): void
    {
        $onlineManager = $this->createOnlineManager();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $hidden = $this->createProduct($branch, 'Hidden Tray', amount: 3);
        $hidden->update(['status' => 'hidden']);
        $shown = $this->createProduct($branch, 'Shown Tray', amount: 3);

        foreach ([[$onlineManager, 'online-manager'], [$branchManager, 'store-manager']] as [$user, $area]) {
            $this->signInPortal($user);
            $status = collect($this->getJson("/api/{$area}/products")->assertOk()->json('data.products'))->pluck('status', 'id');
            $this->assertSame('hidden', $status[$hidden->id]);
            $this->assertSame('active', $status[$shown->id]);
        }
    }

    public function test_online_manager_hides_a_product_online_only_and_customers_stop_seeing_it(): void
    {
        $onlineManager = $this->createOnlineManager();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $hidden = $this->createProduct($branch, 'Hidden Tray', amount: 0);
        $shown = $this->createProduct($branch, 'Shown Tray', amount: 0);
        foreach ([$hidden, $shown] as $product) {
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $onlineStore->id, 'quantity' => 3]);
        }

        $this->signInPortal($onlineManager);
        $this->getJson('/api/online-manager/products')->assertOk()->assertJsonPath('data.products.0.online_visible', true);
        $this->putJson('/api/online-manager/products/'.$hidden->id.'/online-visibility', ['visible' => false])
            ->assertOk()
            ->assertJsonPath('data.product.online_visible', false);
        $managerProducts = collect($this->getJson('/api/online-manager/products')->assertOk()->json('data.products'))->keyBy('id');
        $this->assertFalse($managerProducts[$hidden->id]['online_visible']);
        $this->assertTrue($managerProducts[$shown->id]['online_visible']);

        $catalog = collect($this->getJson('/api/customers/products')->assertOk()->json('data.products'))->pluck('id');
        $this->assertNotContains($hidden->id, $catalog);
        $this->assertContains($shown->id, $catalog);

        // Online only: the branch still sells it in person.
        $this->signInPortal($branchManager);
        $this->getJson('/api/store-manager/pos/products?search=Hidden')->assertOk()->assertJsonPath('data.products.0.id', $hidden->id);
        $this->putJson('/api/online-manager/products/'.$hidden->id.'/online-visibility', ['visible' => true])->assertForbidden();

        $this->signInPortal($onlineManager);
        $this->putJson('/api/online-manager/products/'.$hidden->id.'/online-visibility', ['visible' => true])->assertOk();
        $this->assertContains($hidden->id, collect($this->getJson('/api/customers/products')->json('data.products'))->pluck('id'));
    }

    /** #160: the catalog shows each card's photo count, so the online manager's list carries the gallery like the other roles'. */
    public function test_online_manager_product_list_carries_the_gallery_in_primary_first_order(): void
    {
        $onlineManager = $this->createOnlineManager();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Gallery Tray');
        foreach ([['front.png', false, 0], ['side.png', true, 1], ['back.png', false, 2]] as [$path, $primary, $order]) {
            ProductImage::query()->create(['product_id' => $product->id, 'image_path' => 'product-images/'.$product->id.'/'.$path, 'source' => 'uploaded', 'is_primary' => $primary, 'sort_order' => $order]);
        }

        $this->signInPortal($onlineManager);
        $images = collect($this->getJson('/api/online-manager/products')->assertOk()->json('data.products'))->firstWhere('id', $product->id)['images'] ?? null;

        $this->assertIsArray($images);
        $this->assertCount(3, $images);
        $this->assertStringEndsWith('side.png', $images[0]);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-visibility@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

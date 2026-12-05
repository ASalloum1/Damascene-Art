<?php

namespace Tests\Feature\onlineManagers;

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

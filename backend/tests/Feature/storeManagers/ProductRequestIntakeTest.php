<?php

namespace Tests\Feature\storeManagers;

use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductRequestIntakeTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_manager_submits_existing_stock_for_review_without_changing_stock_or_product(): void
    {
        [$manager, , $requesterStore] = $this->createStoreManagerWithStore();
        [, , $ownerStore] = $this->createStoreManagerWithStore('other-manager@example.com', 'Other Store');
        $product = $this->createProduct($ownerStore, 'Copper Tray', amount: 20);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $requesterStore->id,
            'quantity' => 4,
        ]);

        $this->authenticateWithToken($manager);

        $this->postJson('/api/store-manager/product-requests', [
            'type' => 'addition',
            'product_id' => $product->id,
            'quantity' => 3,
        ])
            ->assertCreated()
            ->assertJsonPath('data.request.type', 'addition')
            ->assertJsonPath('data.request.status', 'pending')
            ->assertJsonPath('data.request.quantity', 3)
            ->assertJsonPath('data.request.preview_quantity', 4)
            ->assertJsonPath('data.request.store.id', $requesterStore->id);

        $this->authenticateWithToken($this->createAdmin());
        $this->getJson('/api/admin/product-requests')->assertOk()->assertJsonPath('data.requests.0.preview_quantity', 4);

        $this->assertSame(4, (int) $balance->fresh()->quantity);
        $this->assertSame(20, (int) $product->fresh()->amount);
        $this->assertSame('Copper Tray', $product->fresh()->name);
    }

    public function test_branch_manager_cannot_use_legacy_product_writes_to_bypass_review(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Copper Tray', amount: 20);

        $this->authenticateWithToken($manager);

        $this->postJson('/api/store-manager/products', [
            'name' => 'Unreviewed product',
            'price' => 100,
            'quantity' => 5,
        ])->assertStatus(405);

        $this->putJson('/api/store-manager/products/'.$product->id, [
            'name' => 'Unreviewed change',
            'price' => 1,
            'quantity' => 99,
        ])->assertStatus(405);

        $this->postJson('/api/store-manager/products/'.$product->id.'/status', [
            'status' => 'hidden',
        ])->assertNotFound();

        $this->deleteJson('/api/store-manager/products/'.$product->id)->assertStatus(405);

        $this->assertDatabaseCount('products', 1);
        $this->assertSame('Copper Tray', $product->fresh()->name);
        $this->assertSame(20, (int) $product->fresh()->amount);
    }

    public function test_branch_manager_cannot_open_either_central_review_queue_or_decide_a_request(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->authenticateWithToken($manager);

        $this->getJson('/api/admin/product-requests')->assertForbidden();
        $this->getJson('/api/online-manager/product-requests')->assertForbidden();
        $this->postJson('/api/store-manager/product-requests/1/review', [
            'decision' => 'approve',
        ])->assertNotFound();
    }
}

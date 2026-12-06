<?php

namespace Tests\Feature\storeManagers;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductRequestWorkflowTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    public function test_branch_submits_new_shared_card_with_a_photo_without_creating_the_product_or_stock(): void
    {
        Storage::fake('public');
        [$manager] = $this->createStoreManagerWithStore();

        $this->signInPortal($manager);

        $response = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Jasmine incense holder',
            'details' => 'Yellow brass, 18 cm, jasmine engraving',
            'price' => 240,
            'quantity' => 3,
            'image' => UploadedFile::fake()->createWithContent('incense-holder.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json']);

        $response->assertCreated()
            ->assertJsonPath('data.request.status', 'pending')
            ->assertJsonPath('data.request.type', 'addition')
            ->assertJsonPath('data.request.quantity', 3)
            ->assertJsonPath('data.request.proposal.name', 'Jasmine incense holder')
            ->assertJsonPath('data.request.proposal.details', 'Yellow brass, 18 cm, jasmine engraving')
            ->assertJsonPath('data.request.proposal.image', fn (string $image) => str_starts_with($image, '/storage/product-requests/'));

        $this->assertDatabaseCount('products', 0);
        $this->assertDatabaseCount('store_stock_balances', 0);
        $this->assertCount(1, Storage::disk('public')->allFiles('product-requests'));
    }

    public function test_two_reviewers_see_the_first_duplicate_link_decision_and_stock_is_added_once(): void
    {
        Storage::fake('public');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Branch');
        [, , $ownerStore] = $this->createStoreManagerWithStore('owner@example.com', 'Owner Store');
        $product = $this->createProduct($ownerStore, 'Jasmine incense holder', amount: 90);
        $branchBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 2,
        ]);
        $ownerBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $ownerStore->id,
            'quantity' => 9,
        ]);
        $admin = $this->createAdmin('stores@example.com');
        $onlineManager = $this->createOnlineManager();

        $this->signInPortal($branchManager);
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Jasmine incense holder duplicate',
            'details' => 'Brass, 18 cm',
            'price' => 240,
            'quantity' => 3,
            'image' => UploadedFile::fake()->createWithContent('duplicate.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('data.request');

        $this->signInPortal($onlineManager);
        $this->getJson('/api/online-manager/product-requests')->assertOk()->assertJsonPath('data.requests.0.preview_quantity', 0);

        $this->signInPortal($admin);
        $this->getJson('/api/admin/product-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.id', $request['id'])
            ->assertJsonPath('data.requests.0.status', 'pending');

        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'link',
            'linked_product_id' => $product->id,
        ])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'linked')
            ->assertJsonPath('data.request.reviewer.id', $admin->id)
            ->assertJsonPath('data.request.resolved_product.id', $product->id);

        $this->signInPortal($onlineManager);
        $this->getJson('/api/online-manager/product-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.status', 'linked')
            ->assertJsonPath('data.requests.0.reviewer.id', $admin->id)
            ->assertJsonPath('data.requests.0.reviewer.name', 'Admin User');

        $this->postJson('/api/online-manager/product-requests/'.$request['id'].'/review', [
            'decision' => 'approve',
        ])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'linked')
            ->assertJsonPath('data.request.reviewer.id', $admin->id);

        $this->assertSame(5, (int) $branchBalance->fresh()->quantity);
        $this->assertSame(9, (int) $ownerBalance->fresh()->quantity);
        $this->assertSame('Jasmine incense holder', $product->fresh()->name);
        $this->assertSame(120.0, (float) $product->fresh()->new_price);
        $this->assertDatabaseCount('products', 1);
    }

    public function test_admin_approval_creates_one_shared_card_and_credits_only_the_requesting_location(): void
    {
        Storage::fake('public');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Brass lantern',
            'details' => 'Hand-cut Damascus pattern',
            'price' => 200,
            'quantity' => 4,
            'qr_enabled' => true,
            'image' => UploadedFile::fake()->createWithContent('lantern.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.request.proposal.qr_enabled', true)
            ->json('data.request');

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'approve',
            'price' => 235,
        ])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved')
            ->assertJsonPath('data.request.proposal.price', 235)
            ->assertJsonPath('data.request.impact.before.quantity', 0)
            ->assertJsonPath('data.request.impact.after.quantity', 4);

        $product = Product::query()->firstOrFail();
        $this->assertNull($product->category_id);
        $this->assertSame('Hand-cut Damascus pattern', $product->details);
        $this->assertSame(235.0, (float) $product->new_price);
        $this->assertTrue((bool) $product->qr_enabled);
        $this->assertSame('QR-DA-'.str_pad((string) $product->id, 3, '0', STR_PAD_LEFT), $product->qr_code);
        $this->assertSame(0, (int) $product->amount);
        $this->assertStringStartsWith('/storage/product-requests/', $product->image);
        $this->assertTrue(Storage::disk('public')->exists(substr($product->image, strlen('/storage/'))));
        $this->assertSame(4, (int) StoreStockBalance::query()->where('store_id', $branch->id)->where('product_id', $product->id)->value('quantity'));
        $this->assertCount(1, Storage::disk('public')->allFiles('product-requests'));

        $this->signInPortal($branchManager);
        $this->getJson('/api/store-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.qr_code', $product->qr_code);
    }

    public function test_admin_approval_preserves_a_new_product_qr_opt_out(): void
    {
        Storage::fake('public');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Unlabelled brass lamp',
            'details' => 'Hand-cut Damascus pattern',
            'price' => 200,
            'quantity' => 2,
            'qr_enabled' => false,
            'image' => UploadedFile::fake()->createWithContent('lamp.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.request.proposal.qr_enabled', false)
            ->json('data.request');

        $this->assertDatabaseCount('products', 0);
        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'approve',
        ])->assertOk()->assertJsonPath('data.request.status', 'approved');

        $product = Product::query()->firstOrFail();
        $this->assertFalse((bool) $product->qr_enabled);
        $this->assertNull($product->qr_code);
        $this->assertSame(2, (int) StoreStockBalance::query()
            ->where('store_id', $branch->id)
            ->where('product_id', $product->id)
            ->value('quantity'));

        $this->signInPortal($branchManager);
        $this->getJson('/api/store-manager/products')->assertOk()
            ->assertJsonPath('data.products.0.qr_enabled', false)
            ->assertJsonPath('data.products.0.qr_code', null);
        $this->getJson('/api/store-manager/pos/products?search='.Product::qrCodeForId($product->id))
            ->assertOk()->assertJsonCount(0, 'data.products');
    }

    public function test_card_modification_waits_for_review_and_does_not_change_location_stock(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Mosaic mirror', amount: 6);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 5,
        ]);
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'name' => 'Updated mosaic mirror',
            'details' => 'Olive wood frame, hand assembled',
            'price' => 180,
        ])->assertCreated()->json('data.request');

        $this->assertSame('Mosaic mirror', $product->fresh()->name);
        $this->assertSame(120.0, (float) $product->fresh()->new_price);

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        $this->assertSame('Updated mosaic mirror', $product->fresh()->name);
        $this->assertSame('Olive wood frame, hand assembled', $product->fresh()->details);
        $this->assertSame(180.0, (float) $product->fresh()->new_price);
        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(6, (int) $product->fresh()->amount);
    }

    public function test_rejection_records_reason_without_adding_stock_or_a_shared_card(): void
    {
        Storage::fake('public');
        [$branchManager] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Unverified brass tray',
            'details' => 'No supplier details',
            'price' => 90,
            'quantity' => 2,
            'image' => UploadedFile::fake()->createWithContent('tray.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request');

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'reject',
            'rejection_reason' => 'The material and supplier are not verified.',
        ])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'rejected')
            ->assertJsonPath('data.request.rejection_reason', 'The material and supplier are not verified.');

        $this->assertDatabaseCount('products', 0);
        $this->assertDatabaseCount('store_stock_balances', 0);
    }

    public function test_admin_and_online_manager_can_add_existing_stock_directly_to_their_allowed_locations(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, amount: 0);
        $admin = $this->createAdmin();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        $this->signInPortal($admin);
        $this->getJson('/api/admin/product-requests/locations')
            ->assertOk()
            ->assertJsonFragment(['id' => $warehouse->id, 'name' => $warehouse->name, 'kind' => 'warehouse'])
            ->assertJsonMissing(['id' => Store::query()->where('system_key', 'online-store')->value('id')]);
        $this->postJson('/api/admin/product-requests/direct-add', [
            'store_id' => $warehouse->id,
            'product_id' => $product->id,
            'quantity' => 7,
        ])
            ->assertCreated()
            ->assertJsonPath('data.request.status', 'approved')
            ->assertJsonPath('data.request.decision', 'direct_add')
            ->assertJsonPath('data.request.impact.after.quantity', 7);

        $onlineManager = $this->createOnlineManager();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->signInPortal($onlineManager);
        $this->postJson('/api/online-manager/product-requests/direct-add', [
            'product_id' => $product->id,
            'quantity' => 2,
        ])
            ->assertCreated()
            ->assertJsonPath('data.request.store.id', $onlineStore->id)
            ->assertJsonPath('data.request.impact.after.quantity', 2);

        $this->assertSame(7, (int) StoreStockBalance::query()->where('store_id', $warehouse->id)->where('product_id', $product->id)->value('quantity'));
        $this->assertSame(2, (int) StoreStockBalance::query()->where('store_id', $onlineStore->id)->where('product_id', $product->id)->value('quantity'));
        $this->assertSame(0, (int) $product->fresh()->amount);
    }

    public function test_direct_addition_of_a_new_card_keeps_the_optional_shared_qr_choice(): void
    {
        Storage::fake('public');
        $onlineManager = $this->createOnlineManager();
        $this->signInPortal($onlineManager);
        $add = fn (string $name, string $qr) => $this->post('/api/online-manager/product-requests/direct-add', [
            'name' => $name,
            'details' => 'Brass, 18 cm',
            'price' => 120,
            'quantity' => 2,
            'qr_enabled' => $qr,
            'image' => UploadedFile::fake()->createWithContent('card.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json'])->assertCreated();

        $add('Direct No QR', '0');
        $add('Direct With QR', '1');
        $this->assertFalse((bool) Product::query()->where('name', 'Direct No QR')->value('qr_enabled'));
        $this->assertTrue((bool) Product::query()->where('name', 'Direct With QR')->value('qr_enabled'));
    }

    public function test_branch_product_table_uses_shared_cards_and_only_its_own_location_balance(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        [, , $otherStore] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $branchProduct = $this->createProduct($branch, 'Branch ceramic bowl', amount: 40);
        $sharedProduct = $this->createProduct($otherStore, 'Other branch shared lamp', amount: 70);
        StoreStockBalance::query()->create([
            'product_id' => $branchProduct->id,
            'store_id' => $branch->id,
            'quantity' => 3,
        ]);
        StoreStockBalance::query()->create([
            'product_id' => $sharedProduct->id,
            'store_id' => $otherStore->id,
            'quantity' => 8,
        ]);

        $this->signInPortal($branchManager);
        $response = $this->getJson('/api/store-manager/products')->assertOk();
        $products = collect($response->json('data.products'))->keyBy('id');

        $this->assertCount(2, $products);
        $this->assertSame(3, $products[$branchProduct->id]['stock']);
        $this->assertSame(0, $products[$sharedProduct->id]['stock']);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Reviewer',
            'email' => 'online-reviewer@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

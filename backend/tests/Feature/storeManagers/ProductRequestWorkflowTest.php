<?php

namespace Tests\Feature\storeManagers;

use App\Jobs\TranslateProductName;
use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\ProductRequestGalleryService;
use App\Services\backoffice\ProductRequestService;
use App\Services\shared\ProductImageCleanupService;
use App\Services\shared\ProductImageGalleryService;
use App\Support\ProductImagePath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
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
        Storage::fake('local');
        [$manager] = $this->createStoreManagerWithStore();

        $this->signInPortal($manager);

        $response = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Jasmine incense holder',
            'details' => 'Yellow brass, 18 cm, jasmine engraving',
            'price' => 240,
            'quantity' => 3,
            'images' => [UploadedFile::fake()->createWithContent('incense-holder.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json']);

        $response->assertCreated()
            ->assertJsonPath('data.request.status', 'pending')
            ->assertJsonPath('data.request.type', 'addition')
            ->assertJsonPath('data.request.quantity', 3)
            ->assertJsonPath('data.request.proposal.name', 'Jasmine incense holder')
            ->assertJsonPath('data.request.proposal.details', 'Yellow brass, 18 cm, jasmine engraving')
            ->assertJsonPath('data.request.proposal.gallery.entries.0.image_url', fn (string $image) => str_contains($image, '/api/scene/product-requests/'));

        $this->assertDatabaseCount('products', 0);
        $this->assertDatabaseCount('store_stock_balances', 0);
        $this->assertCount(1, Storage::disk('local')->allFiles('product-request-drafts'));
        $this->assertCount(0, Storage::disk('public')->allFiles());
    }

    public function test_manager_catalogs_distinguish_zero_at_the_site_from_no_balance_there(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createOnlineManager();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $branchOnly = $this->createLegacyProduct($branch, 'Branch only');
        $onlineOnly = $this->createLegacyProduct($branch, 'Online only');
        StoreStockBalance::query()->create(['store_id' => $branch->id, 'product_id' => $branchOnly->id, 'quantity' => 0]);
        StoreStockBalance::query()->create(['store_id' => $onlineStore->id, 'product_id' => $onlineOnly->id, 'quantity' => 0]);

        foreach ([
            [$manager, '/api/store-manager/products', 'stock', $branchOnly, $onlineOnly],
            [$onlineManager, '/api/online-manager/products', 'own_stock', $onlineOnly, $branchOnly],
        ] as [$actor, $endpoint, $quantity, $local, $other]) {
            $this->signInPortal($actor);
            $products = collect($this->getJson($endpoint)->assertOk()->json('data.products'))->keyBy('id');
            $this->assertSame(0, $products[$local->id][$quantity]);
            $this->assertTrue($products[$local->id]['has_site_balance']);
            $this->assertSame(0, $products[$other->id][$quantity]);
            $this->assertFalse($products[$other->id]['has_site_balance']);
        }
    }

    public function test_branch_submits_a_private_multi_image_gallery_proposal_until_review(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);

        $response = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Mother-of-pearl box',
            'details' => 'Walnut with pearl inlay',
            'price' => 240,
            'quantity' => 2,
            'gallery' => json_encode([
                'base_fingerprint' => null,
                'revision' => 0,
                'entries' => [
                    ['new_image_index' => 0, 'is_primary' => true],
                    ['new_image_index' => 1, 'is_primary' => false],
                ],
            ], JSON_THROW_ON_ERROR),
            'images' => [
                UploadedFile::fake()->createWithContent('front.png', base64_decode(self::PNG_BASE64)),
                UploadedFile::fake()->createWithContent('detail.png', base64_decode(self::PNG_BASE64)),
            ],
        ], ['Accept' => 'application/json']);

        $response->assertCreated()
            ->assertJsonCount(2, 'data.request.proposal.gallery.entries')
            ->assertJsonPath('data.request.proposal.gallery.entries.0.status', 'added')
            ->assertJsonPath('data.request.proposal.gallery.entries.0.is_primary', true)
            ->assertJsonPath('data.request.proposal.gallery.entries.1.is_primary', false)
            ->assertJsonPath('data.request.proposal.gallery.entries.0.image_url', fn (string $url) => str_contains($url, '/api/scene/product-requests/'));

        $this->assertDatabaseCount('products', 0);
        $this->assertDatabaseCount('product_images', 0);
        $this->assertCount(2, Storage::disk('local')->allFiles('product-request-drafts'));
        $this->assertCount(0, Storage::disk('public')->allFiles());
    }

    public function test_branch_can_open_a_change_request_from_the_current_legacy_primary_image(): void
    {
        Storage::fake('public');
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Legacy gallery fixture');

        $this->signInPortal($manager);
        $this->getJson('/api/store-manager/products/'.$product->id.'/images')
            ->assertOk()
            ->assertJsonCount(1, 'data.images')
            ->assertJsonPath('data.images.0.is_primary', true);

        $this->assertDatabaseCount('product_images', 1);
        $this->assertSame($product->image, ProductImage::query()->firstOrFail()->image_path);
    }

    public function test_gallery_manifests_cannot_forge_private_paths_provenance_or_other_product_images(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Gallery security fixture');
        $otherProduct = $this->createLegacyProduct($store, 'Other gallery fixture');
        $this->signInPortal($manager);

        $productImage = $this->getJson('/api/store-manager/products/'.$product->id.'/images')
            ->assertOk()->json('data.images.0');
        $otherImage = $this->getJson('/api/store-manager/products/'.$otherProduct->id.'/images')
            ->assertOk()->json('data.images.0');

        $submitted = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Forged image proposal',
            'details' => 'Server controlled image ownership',
            'price' => 160,
            'quantity' => 1,
            'gallery' => json_encode([
                'base_fingerprint' => null,
                'revision' => 0,
                'entries' => [[
                    'new_image_index' => 0,
                    'is_primary' => true,
                    'removed' => false,
                    'private_path' => 'product-request-drafts/forged/secret.png',
                    'source' => 'marketing_scene',
                    'uploaded_by_user_id' => 999999,
                ]],
            ], JSON_THROW_ON_ERROR),
            'images' => [UploadedFile::fake()->createWithContent('owned.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated();

        $requestId = $submitted->json('data.request.id');
        $entry = $submitted->json('data.request.proposal.gallery.entries.0');
        $storedEntry = ProductRequest::query()->findOrFail($requestId)->proposal['gallery']['entries'][0];
        $this->assertSame(36, strlen($entry['draft_image_id']));
        $this->assertSame('uploaded', $entry['source']);
        $this->assertSame($manager->id, (int) $entry['uploaded_by_user_id']);
        $this->assertStringStartsWith('product-request-drafts/'.$requestId.'/', $storedEntry['private_path']);
        $this->assertStringNotContainsString('private_path', $submitted->getContent());
        $this->assertStringNotContainsString('product-request-drafts/forged', $submitted->getContent());
        Storage::disk('local')->assertExists($storedEntry['private_path']);

        $this->postJson('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'name' => $product->name,
            'details' => $product->details,
            'price' => $product->new_price,
            'gallery' => json_encode([
                'base_fingerprint' => $this->getJson('/api/store-manager/products/'.$product->id.'/images')->json('data.fingerprint'),
                'revision' => 0,
                'entries' => [
                    ['product_image_id' => $otherImage['id'], 'is_primary' => true, 'removed' => false],
                ],
            ], JSON_THROW_ON_ERROR),
        ])->assertStatus(422);

        $this->assertDatabaseCount('product_requests', 1);
        $this->assertDatabaseHas('product_images', ['id' => $productImage['id'], 'product_id' => $product->id]);
        $this->assertDatabaseHas('product_images', ['id' => $otherImage['id'], 'product_id' => $otherProduct->id]);
    }

    public function test_modification_gallery_stays_private_until_review_and_publishes_restoration_order_and_primary(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Gallery edit fixture');
        $this->signInPortal($manager);

        $baseline = $this->getJson('/api/store-manager/products/'.$product->id.'/images')
            ->assertOk()
            ->json('data');
        $liveImageBefore = $product->fresh()->image;
        $supplement = app(ProductImageGalleryService::class)->upload(
            $product,
            [UploadedFile::fake()->createWithContent('supplement.png', base64_decode(self::PNG_BASE64))],
            $manager,
        );
        $baseline = $this->getJson('/api/store-manager/products/'.$product->id.'/images')->assertOk()->json('data');
        $legacyImage = $baseline['images'][0];
        $supplementImage = $baseline['images'][1];
        $this->assertSame($supplement[1]['id'], $supplementImage['id']);

        $submitted = $this->post('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'name' => 'Gallery edit fixture',
            'details' => 'Proposed card details',
            'price' => 120,
            'gallery' => json_encode([
                'base_fingerprint' => $baseline['fingerprint'],
                'revision' => 0,
                'entries' => [
                    ['product_image_id' => $legacyImage['id'], 'removed' => true, 'is_primary' => false],
                    ['product_image_id' => $supplementImage['id'], 'removed' => false, 'is_primary' => false],
                    ['new_image_index' => 0, 'removed' => false, 'is_primary' => true],
                ],
            ], JSON_THROW_ON_ERROR),
            'images' => [UploadedFile::fake()->createWithContent('new-view.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated();
        $requestId = $submitted->json('data.request.id');
        $submittedEntries = $submitted->json('data.request.proposal.gallery.entries');
        // The branch's arrangement is kept; the primary flag does not move the entry.
        $draftId = $submittedEntries[2]['draft_image_id'];
        $this->assertSame([$legacyImage['id'], $supplementImage['id']], [$submittedEntries[0]['product_image_id'], $submittedEntries[1]['product_image_id']]);
        $this->assertTrue($submittedEntries[0]['removed']);
        $this->assertFalse($submittedEntries[1]['is_primary']);
        $this->assertTrue($submittedEntries[2]['is_primary']);
        $this->assertSame([0, 1, 2], array_column($submittedEntries, 'sort_order'));
        $this->assertSame($submittedEntries[2]['image_url'], $submitted->json('data.request.proposal.image'));
        $this->assertStringNotContainsString('private_path', $submitted->getContent());
        $this->assertDatabaseCount('product_images', 2);
        Storage::disk('public')->assertExists($supplementImage['image_path']);
        $this->assertCount(1, Storage::disk('local')->allFiles('product-request-drafts/'.$requestId));

        $reviewer = $this->createAdmin();
        $this->signInPortal($reviewer);
        $this->postJson('/api/admin/product-requests/'.$requestId.'/review', [
            'decision' => 'approve',
            'gallery' => json_encode([
                'base_fingerprint' => $baseline['fingerprint'],
                'revision' => 0,
                'entries' => [],
            ], JSON_THROW_ON_ERROR),
        ])->assertStatus(409);
        $this->assertSame('pending', ProductRequest::query()->findOrFail($requestId)->status);

        $reviewed = $this->postJson('/api/admin/product-requests/'.$requestId.'/review', [
            'decision' => 'approve',
            'gallery' => json_encode([
                'base_fingerprint' => $baseline['fingerprint'],
                'revision' => $submitted->json('data.request.proposal.gallery.revision'),
                'entries' => [
                    ['draft_image_id' => $draftId, 'removed' => false, 'is_primary' => false],
                    ['product_image_id' => $supplementImage['id'], 'removed' => true, 'is_primary' => false],
                    ['product_image_id' => $legacyImage['id'], 'removed' => false, 'is_primary' => true],
                ],
            ], JSON_THROW_ON_ERROR),
        ])->assertOk();

        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertSame([
            (int) ProductImage::query()->where('publication_key', $draftId)->value('id'),
            (int) $legacyImage['id'],
        ], $gallery->pluck('id')->map(fn ($id): int => (int) $id)->all());
        $this->assertFalse($gallery->get(0)->is_primary);
        $this->assertTrue($gallery->get(1)->is_primary);
        $this->assertSame(ProductImagePath::url($gallery->get(1)->image_path), $product->fresh()->image);
        $this->assertSame($manager->id, (int) $gallery->get(0)->created_by_user_id);
        $this->assertSame($reviewer->id, (int) $gallery->get(0)->approved_by_user_id);
        $reviewedEntries = $reviewed->json('data.request.proposal.gallery.entries');
        $this->assertCount(2, $reviewedEntries);
        $this->assertTrue(collect($reviewedEntries)->every(fn (array $entry): bool => ! $entry['removed'] && $entry['status'] === null));
        $this->assertNull($reviewed->json('data.request.proposal.gallery_publication'));
        $this->assertDatabaseMissing('product_image_cleanup_outbox', [
            'disk' => 'local',
            'path' => 'product-request-drafts/'.$requestId.'/'.$draftId.'.png',
        ]);
        $this->assertDatabaseMissing('product_image_cleanup_outbox', [
            'disk' => 'public',
            'path' => $supplementImage['image_path'],
        ]);
        $this->assertCount(0, Storage::disk('local')->allFiles('product-request-drafts/'.$requestId));
        Storage::disk('public')->assertMissing($supplementImage['image_path']);
        $customerProducts = $this->getJson('/api/customers/products')->assertOk()->json('data.products');
        $customerProduct = collect($customerProducts)->firstWhere('id', $product->id);
        $this->assertSame([
            ProductImagePath::url($gallery->get(1)->image_path),
            ProductImagePath::url($gallery->get(0)->image_path),
        ], $customerProduct['images']);
    }

    public function test_two_reviewers_see_the_first_duplicate_link_decision_and_stock_is_added_once(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Branch');
        [, , $ownerStore] = $this->createStoreManagerWithStore('owner@example.com', 'Owner Store');
        $product = $this->createLegacyProduct($ownerStore, 'Jasmine incense holder', amount: 90);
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
            'images' => [UploadedFile::fake()->createWithContent('duplicate.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('data.request');

        $this->signInPortal($branchManager);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])->assertForbidden();
        $this->postJson('/api/online-manager/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])->assertForbidden();

        $this->signInPortal($onlineManager);
        $this->getJson('/api/online-manager/product-requests')->assertOk()->assertJsonPath('data.requests.0.preview_quantity', 0);
        $galleryBeforeLink = $this->getJson('/api/online-manager/products/'.$product->id.'/images')
            ->assertOk()->json('data.images');
        $productImageBeforeLink = $product->fresh()->image;

        $this->postJson('/api/online-manager/product-requests/'.$request['id'].'/review', [
            'decision' => 'link',
            'linked_product_id' => $product->id,
            'name_en' => 'Unrelated rename',
        ])->assertUnprocessable()->assertJsonValidationErrors('name_en');
        $this->postJson('/api/online-manager/product-requests/'.$request['id'].'/review', [
            'decision' => 'link',
            'linked_product_id' => $product->id,
            'max_quantity_per_order' => 1,
        ])->assertUnprocessable()->assertJsonValidationErrors('max_quantity_per_order');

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
        $galleryAfterLink = $this->getJson('/api/online-manager/products/'.$product->id.'/images')
            ->assertOk()->json('data.images');
        $this->assertSame(
            array_map(fn (array $image): array => [$image['id'], $image['sort_order'], $image['is_primary']], $galleryBeforeLink),
            array_map(fn (array $image): array => [$image['id'], $image['sort_order'], $image['is_primary']], $galleryAfterLink),
        );
        $this->assertSame($productImageBeforeLink, $product->fresh()->image);
        $this->assertCount(0, Storage::disk('local')->allFiles('product-request-drafts'));
    }

    public function test_admin_approval_creates_one_shared_card_and_credits_only_the_requesting_location(): void
    {
        Storage::fake('public');
        Storage::fake('local');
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
            'images' => [UploadedFile::fake()->createWithContent('lantern.png', base64_decode(self::PNG_BASE64))],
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
        $this->assertStringStartsWith('/storage/product-images/'.$product->id.'/requests/', $product->image);
        $this->assertTrue(Storage::disk('public')->exists(substr($product->image, strlen('/storage/'))));
        $this->assertSame(4, (int) StoreStockBalance::query()->where('store_id', $branch->id)->where('product_id', $product->id)->value('quantity'));
        $this->assertDatabaseCount('product_images', 1);
        $this->assertCount(0, Storage::disk('local')->allFiles('product-request-drafts'));

        $this->signInPortal($branchManager);
        $this->getJson('/api/store-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.qr_code', $product->qr_code);
    }

    public function test_online_direct_add_accepts_a_staff_english_name_only_for_new_products(): void
    {
        Storage::fake('public');
        $this->signInPortal($this->createOnlineManager());
        $url = '/api/online-manager/product-requests/direct-add';
        $add = fn ($name) => $this->post($url, [
            'name' => 'صينية نحاس محفورة',
            'name_en' => $name,
            'details' => 'Copper',
            'price' => 80,
            'quantity' => 3,
            'images' => [UploadedFile::fake()->createWithContent('tray.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json']);

        $add('صينية')->assertUnprocessable()->assertJsonValidationErrors('name_en');
        $id = $add('Engraved Copper Tray')->assertCreated()->json('data.request.resolved_product.id');
        $this->postJson($url, ['product_id' => $id, 'quantity' => 1, 'name_en' => 'Other Tray'])
            ->assertUnprocessable()->assertJsonValidationErrors('name_en');
        $this->getJson('/api/online-manager/products')->assertOk()
            ->assertJsonPath('data.products.0.name_en', 'Engraved Copper Tray')
            ->assertJsonPath('data.products.0.english_name', 'Engraved Copper Tray');
    }

    public function test_online_card_edit_validates_preserves_and_clears_the_english_name(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'صينية نحاس');
        $this->signInPortal($this->createOnlineManager());
        $url = '/api/online-manager/products/'.$product->id;
        $this->putJson($url, ['name_en' => str_repeat('a', 71)])
            ->assertUnprocessable()->assertJsonValidationErrors('name_en');
        $this->putJson($url, ['name_en' => 'Copper Tray'])->assertOk()
            ->assertJsonPath('data.product.name_en', 'Copper Tray');
        $this->putJson($url, ['price' => 90])->assertOk()
            ->assertJsonPath('data.product.name_en', 'Copper Tray');
        $this->putJson($url, ['name_en' => ''])->assertOk()->assertJsonPath('data.product.name_en', null);
        $this->getJson('/api/online-manager/products')->assertOk()->assertJsonPath('data.products.0.name_en', null);
    }

    public static function englishNameReviews(): array
    {
        return [['admin', 'approve'], ['admin', 'edit'], ['online-manager', 'approve'], ['online-manager', 'edit']];
    }

    #[DataProvider('englishNameReviews')]
    public function test_only_the_reviewer_can_set_an_english_name_for_a_new_card(string $role, string $decision): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $id = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'فانوس نحاس',
            'name_en' => 'Branch override',
            'details' => 'Brass',
            'price' => 80,
            'quantity' => 2,
            'images' => [UploadedFile::fake()->createWithContent('lamp.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonMissingPath('data.request.proposal.name_en')->json('data.request.id');

        $this->signInPortal($role === 'admin' ? $this->createAdmin() : $this->createOnlineManager());
        $review = "/api/$role/product-requests/$id/review";
        $this->postJson($review, ['decision' => $decision, 'name_en' => 'فانوس'])
            ->assertUnprocessable()->assertJsonValidationErrors('name_en');
        $this->postJson($review, ['decision' => $decision, 'name_en' => 'Brass Lantern'])->assertOk();
        $this->getJson("/api/$role/products")->assertOk()
            ->assertJsonPath('data.products.0.name_en', 'Brass Lantern');
    }

    public static function additionReviews(): array
    {
        return [
            ['admin', 'approve', '2', 2],
            ['online-manager', 'edit', '3', 3],
            ['admin', 'edit', '', null],
            ['online-manager', 'approve', '', null],
        ];
    }

    #[DataProvider('additionReviews')]
    public function test_only_the_reviewer_sets_the_order_limit_for_a_new_card(string $role, string $decision, string $limit, ?int $expected): void
    {
        config(['cart.max_quantity_per_order' => 3]);
        Storage::fake('public');
        Storage::fake('local');
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $id = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Brass lantern',
            'details' => 'Hand-cut Damascus pattern',
            'price' => 200,
            'quantity' => 4,
            'max_quantity_per_order' => 1,
            'images' => [UploadedFile::fake()->createWithContent('lantern.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonMissingPath('data.request.proposal.max_quantity_per_order')
            ->json('data.request.id');
        $this->assertArrayNotHasKey('max_quantity_per_order', ProductRequest::findOrFail($id)->proposal);

        $this->signInPortal($role === 'admin' ? $this->createAdmin() : $this->createOnlineManager());
        $url = "/api/$role/product-requests/$id/review";
        $this->postJson($url, ['decision' => $decision, 'max_quantity_per_order' => 4])
            ->assertUnprocessable()->assertJsonValidationErrors('max_quantity_per_order')
            ->assertJsonPath('global_order_limit', 3);

        $this->post($url, [
            'decision' => $decision,
            'max_quantity_per_order' => $limit,
        ], ['Accept' => 'application/json'])->assertOk();
        $this->assertSame($expected, Product::sole()->max_quantity_per_order);
    }

    public function test_admin_approval_preserves_a_new_product_qr_opt_out(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Unlabelled brass lamp',
            'name_en' => 'Branch override',
            'details' => 'Hand-cut Damascus pattern',
            'price' => 200,
            'quantity' => 2,
            'qr_enabled' => false,
            'images' => [UploadedFile::fake()->createWithContent('lamp.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.request.proposal.qr_enabled', false)
            ->json('data.request');

        $this->assertDatabaseCount('products', 0);
        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'approve',
        ])->assertOk()->assertJsonPath('data.request.status', 'approved');

        $product = Product::query()->firstOrFail();
        $this->assertNull($product->name_en);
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
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic mirror', amount: 6);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 5,
        ]);
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $galleryBefore = $this->getJson('/api/store-manager/products/'.$product->id.'/images')
            ->assertOk()->json('data.images');
        $productImageBefore = $product->fresh()->image;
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
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'approve',
            'name_en' => 'Unrelated rename',
        ])->assertUnprocessable()->assertJsonValidationErrors('name_en');
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'approve',
            'max_quantity_per_order' => 1,
        ])->assertUnprocessable()->assertJsonValidationErrors('max_quantity_per_order');

        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        $this->assertSame('Updated mosaic mirror', $product->fresh()->name);
        $this->assertSame('Olive wood frame, hand assembled', $product->fresh()->details);
        $this->assertSame(180.0, (float) $product->fresh()->new_price);
        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(6, (int) $product->fresh()->amount);
        $galleryAfter = $this->getJson('/api/admin/products/'.$product->id.'/images')
            ->assertOk()->json('data.images');
        $this->assertSame(
            array_map(fn (array $image): array => [$image['id'], $image['sort_order'], $image['is_primary']], $galleryBefore),
            array_map(fn (array $image): array => [$image['id'], $image['sort_order'], $image['is_primary']], $galleryAfter),
        );
        $this->assertSame($productImageBefore, $product->fresh()->image);
    }

    public function test_existing_product_keeps_its_active_gallery_during_a_publication_retry(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Deferred gallery edit');
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $baseline = $this->getJson('/api/store-manager/products/'.$product->id.'/images')
            ->assertOk()
            ->json('data');
        $liveImageBefore = $product->fresh()->image;
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'gallery' => json_encode([
                'base_fingerprint' => $baseline['fingerprint'],
                'revision' => 0,
                'entries' => [
                    ['product_image_id' => $baseline['images'][0]['id'], 'is_primary' => true, 'removed' => false],
                    ['new_image_index' => 0, 'is_primary' => false, 'removed' => false],
                ],
            ], JSON_THROW_ON_ERROR),
            'images' => [UploadedFile::fake()->createWithContent('replacement.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request');

        $galleryService = app(ProductRequestGalleryService::class);
        $deferredPublisher = \Mockery::mock(ProductRequestGalleryService::class, [
            app(ProductImageGalleryService::class),
            app(ProductImageCleanupService::class),
        ])->makePartial();
        $publishAttempts = 0;
        $transactionLevel = DB::transactionLevel();
        $deferredPublisher->shouldReceive('publish')->twice()->andReturnUsing(function (
            int $requestId,
            User $actor,
        ) use ($galleryService, &$publishAttempts, $transactionLevel) {
            $this->assertSame($transactionLevel, DB::transactionLevel());
            if ($publishAttempts++ === 0) {
                $this->assertSame('approved', ProductRequest::query()->findOrFail($requestId)->status);

                return ProductRequest::query()->findOrFail($requestId);
            }

            return $galleryService->publish($requestId, $actor);
        });
        $this->app->instance(ProductRequestGalleryService::class, $deferredPublisher);

        $this->signInPortal($admin);
        $pending = $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.proposal.gallery_publication.status', 'approved_pending_publication');
        $this->assertSame('active', $product->fresh()->status);
        $this->assertNull($product->fresh()->pending_initial_gallery_request_id);
        $this->assertSame(
            array_map(fn (array $image): int => (int) $image['id'], $baseline['images']),
            ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->pluck('id')->map(fn ($id): int => (int) $id)->all(),
        );
        $this->assertSame($liveImageBefore, $product->fresh()->image);

        $published = $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk();
        $this->assertNull($published->json('data.request.proposal.gallery_publication'));
        $this->assertCount(2, ProductImage::query()->where('product_id', $product->id)->get());
        $this->assertSame('active', $product->fresh()->status);
        $this->assertSame('approved_pending_publication', $pending->json('data.request.proposal.gallery_publication.status'));
    }

    public function test_a_retried_publication_with_a_non_leading_primary_is_recognised_as_applied(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Retried gallery edit');
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $baseline = $this->getJson('/api/store-manager/products/'.$product->id.'/images')->assertOk()->json('data');
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'gallery' => json_encode([
                'base_fingerprint' => $baseline['fingerprint'],
                'revision' => 0,
                'entries' => [
                    ['product_image_id' => $baseline['images'][0]['id'], 'is_primary' => false, 'removed' => false],
                    ['new_image_index' => 0, 'is_primary' => true, 'removed' => false],
                ],
            ], JSON_THROW_ON_ERROR),
            'images' => [UploadedFile::fake()->createWithContent('new-primary.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request');

        $galleryService = app(ProductRequestGalleryService::class);
        $deferredPublisher = \Mockery::mock(ProductRequestGalleryService::class, [
            app(ProductImageGalleryService::class),
            app(ProductImageCleanupService::class),
        ])->makePartial();
        $attempts = 0;
        $deferredPublisher->shouldReceive('publish')->andReturnUsing(function (int $requestId, User $actor) use ($galleryService, &$attempts) {
            return $attempts++ === 0
                ? ProductRequest::query()->findOrFail($requestId)
                : $galleryService->publish($requestId, $actor);
        });
        $this->app->instance(ProductRequestGalleryService::class, $deferredPublisher);

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.proposal.gallery_publication.status', 'approved_pending_publication');

        // Simulate a crash after the gallery was activated but before the request was finalised.
        $plan = ProductRequest::query()->findOrFail($request['id'])->proposal['gallery_publication'];
        foreach ($plan['entries'] as $entry) {
            if (isset($entry['private_path'])) {
                Storage::disk('public')->put($entry['public_path'], Storage::disk('local')->get($entry['private_path']));
            }
        }
        app(ProductImageGalleryService::class)->applyRequestPlan($product->fresh(), $plan, (int) $request['id']);
        $applied = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertSame((int) $baseline['images'][0]['id'], (int) $applied->get(0)->id);
        $this->assertFalse($applied->get(0)->is_primary);
        $this->assertTrue($applied->get(1)->is_primary);

        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.proposal.gallery_publication', null);
        $this->assertSame(
            $applied->pluck('id')->all(),
            ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->pluck('id')->all(),
        );
    }

    public function test_rejection_records_reason_without_adding_stock_or_a_shared_card(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Unverified brass tray',
            'details' => 'No supplier details',
            'price' => 90,
            'quantity' => 2,
            'images' => [UploadedFile::fake()->createWithContent('tray.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request');

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'reject',
            'name_en' => 'تجاهل',
            'max_quantity_per_order' => -1,
            'rejection_reason' => 'The material and supplier are not verified.',
        ])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'rejected')
            ->assertJsonPath('data.request.rejection_reason', 'The material and supplier are not verified.');

        $this->assertDatabaseCount('products', 0);
        $this->assertDatabaseCount('store_stock_balances', 0);
        $this->assertArrayNotHasKey('gallery', ProductRequest::query()->findOrFail($request['id'])->proposal);
        $this->assertArrayNotHasKey('max_quantity_per_order', ProductRequest::query()->findOrFail($request['id'])->proposal);
        $this->assertCount(0, Storage::disk('local')->allFiles('product-request-drafts/'.$request['id']));
    }

    public function test_admin_direct_add_locations_include_open_branches_and_exclude_closed_ones(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $downtown = Store::create(['name' => 'Damascene Art Downtown', 'kind' => 'physical', 'status' => 'open']);
        Store::create(['name' => 'Damascene Art Coast', 'kind' => 'physical', 'status' => 'open']);
        Store::create(['name' => 'Closed branch', 'kind' => 'physical', 'status' => 'closed']);

        $locations = $this->signInPortal($this->createAdmin())->getJson('/api/admin/product-requests/locations')
            ->assertOk()->json('data.locations');
        $this->assertEqualsCanonicalizing(
            [Store::where('system_key', 'central-warehouse')->value('name'), 'Damascene Art Downtown', 'Damascene Art Coast'],
            array_column($locations, 'name'),
        );

        // A listed open branch also accepts the stock it is offered for.
        $product = $this->createLegacyProduct($downtown, amount: 0);
        $this->postJson('/api/admin/product-requests/direct-add', [
            'store_id' => $downtown->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ])->assertCreated()->assertJsonPath('data.request.store.id', $downtown->id);
        $this->assertSame(3, (int) StoreStockBalance::query()->where('store_id', $downtown->id)->where('product_id', $product->id)->value('quantity'));
    }

    public function test_admin_direct_add_to_a_disabled_or_closed_branch_is_refused_before_anything_is_written(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Queue::fake();
        // The scene service draws the draft; the chatbot settings let a new Arabic card queue its translation.
        config(['services.scene.url' => 'http://scene.internal:18003', 'services.scene.api_key' => 'test-scene-key',
            'services.chatbot.url' => 'http://chatbot.internal:18001', 'services.chatbot.api_key' => 'test-only-key']);
        Http::preventStrayRequests();
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [, , $active] = $this->createStoreManagerWithStore();
        $disabled = Store::create(['name' => 'Disabled branch', 'kind' => 'physical', 'status' => 'disabled']);
        $closed = Store::create(['name' => 'Closed branch', 'kind' => 'physical', 'status' => 'closed']);
        $product = $this->createLegacyProduct($active, amount: 0);
        $this->signInPortal($this->createAdmin());
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));
        $draftId = $this->post('/api/staff/scene/marketing', ['theme_id' => 'damascus', 'image' => $png('source.png')], ['Accept' => 'application/json'])
            ->assertOk()->json('id');
        $newCard = fn () => ['name' => 'صندوق نحاسي', 'details' => 'Brass, 18 cm', 'price' => 50, 'quantity' => 2,
            'images' => [$png('card.png')], 'scene_draft_id' => $draftId, 'scene_index' => 1];
        // Every table the successful path writes, plus both disks' files.
        $snapshot = fn (): array => [
            ...collect(['products', 'product_images', 'store_stock_balances', 'product_requests', 'marketing_scene_drafts'])
                ->mapWithKeys(fn (string $table) => [$table => DB::table($table)->get()->toJson()])->all(),
            'public_files' => Storage::disk('public')->allFiles(),
            'local_files' => Storage::disk('local')->allFiles(),
        ];
        $before = $snapshot();

        foreach ([$disabled, $closed] as $store) {
            foreach ([['product_id' => $product->id, 'quantity' => 4], $newCard()] as $payload) {
                $this->post('/api/admin/product-requests/direct-add', ['store_id' => $store->id] + $payload, ['Accept' => 'application/json'])
                    ->assertStatus(422)
                    ->assertJsonPath('errors.store_id.0', 'هذا الموقع غير متاح لإضافة المخزون. اختر موقعاً متاحاً.');
            }
        }
        $this->assertSame($before, $snapshot());
        $this->assertSame('pending', MarketingSceneDraft::query()->findOrFail($draftId)->status);
        Queue::assertNothingPushed();

        // An active branch still accepts both, and the same snapshot then sees the writes it guards.
        $this->postJson('/api/admin/product-requests/direct-add', ['store_id' => $active->id, 'product_id' => $product->id, 'quantity' => 5])
            ->assertCreated()->assertJsonPath('data.request.store.id', $active->id);
        $this->assertSame(5, (int) StoreStockBalance::query()->where('store_id', $active->id)->where('product_id', $product->id)->value('quantity'));
        $this->post('/api/admin/product-requests/direct-add', ['store_id' => $active->id] + $newCard(), ['Accept' => 'application/json'])
            ->assertCreated();
        $after = $snapshot();
        foreach (array_keys($before) as $part) {
            $this->assertNotSame($before[$part], $after[$part], $part.' did not change on a successful add');
        }
        $this->assertSame('approved', MarketingSceneDraft::query()->findOrFail($draftId)->status);
        Queue::assertPushed(TranslateProductName::class);
    }

    public function test_direct_add_rereads_the_location_so_a_branch_disabled_after_loading_is_refused(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, amount: 0);
        $loaded = Store::query()->findOrFail($branch->id);
        Store::query()->whereKey($branch->id)->update(['status' => 'disabled']);

        try {
            app(ProductRequestService::class)->directAdd($this->createAdmin(), $loaded, ['product_id' => $product->id, 'quantity' => 2]);
            $this->fail('A branch disabled after it was loaded accepted stock.');
        } catch (ValidationException $exception) {
            $this->assertSame([ProductRequestService::UNAVAILABLE_LOCATION_MESSAGE], $exception->errors()['store_id']);
        }
        $this->assertSame(0, ProductRequest::query()->count());
        $this->assertFalse(StoreStockBalance::query()->where('store_id', $branch->id)->where('product_id', $product->id)->where('quantity', '>', 0)->exists());
    }

    public function test_admin_and_online_manager_can_add_existing_stock_directly_to_their_allowed_locations(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, amount: 0);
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
            'images' => [UploadedFile::fake()->createWithContent('card.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated();

        $add('Direct No QR', '0');
        $add('Direct With QR', '1');
        $this->assertFalse((bool) Product::query()->where('name', 'Direct No QR')->value('qr_enabled'));
        $this->assertTrue((bool) Product::query()->where('name', 'Direct With QR')->value('qr_enabled'));
    }

    public function test_admin_direct_addition_of_a_new_card_publishes_an_ordered_gallery_with_the_chosen_primary(): void
    {
        Storage::fake('public');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $this->signInPortal($this->createAdmin());
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));

        $response = $this->post('/api/admin/product-requests/direct-add', [
            'store_id' => $warehouse->id,
            'name' => 'Inlaid chess box',
            'details' => 'Walnut, 30 cm',
            'price' => 300,
            'quantity' => 4,
            'images' => [$png('front.png'), $png('side.png'), $png('detail.png')],
            'primary_index' => 1,
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.request.decision', 'direct_add')
            ->assertJsonPath('data.request.impact.after.quantity', 4);

        $product = Product::query()->where('name', 'Inlaid chess box')->sole();
        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertCount(3, $gallery);
        $this->assertSame([false, true, false], $gallery->pluck('is_primary')->map(fn ($value): bool => (bool) $value)->all());
        $this->assertSame([0, 1, 2], $gallery->pluck('sort_order')->map(fn ($value): int => (int) $value)->all());
        foreach ($gallery as $image) {
            Storage::disk('public')->assertExists($image->image_path);
            $this->assertDatabaseHas('product_image_visual_search_outbox', ['product_image_id' => $image->id, 'action' => 'upsert']);
        }
        $primaryUrl = ProductImagePath::url($gallery->get(1)->image_path);
        $this->assertSame($primaryUrl, $product->image);
        $this->assertSame($primaryUrl, $response->json('data.request.resolved_product.image'));
        $this->assertStringEndsWith($gallery->get(1)->image_path, $response->json('data.request.proposal.image'));
        $this->getJson('/api/admin/products/'.$product->id.'/images')
            ->assertOk()
            ->assertJsonPath('data.images.1.is_primary', true);
    }

    public function test_online_direct_addition_accepts_a_gallery_and_defaults_the_primary_to_the_first_image(): void
    {
        Storage::fake('public');
        $this->signInPortal($this->createOnlineManager());
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));

        $this->post('/api/online-manager/product-requests/direct-add', [
            'name' => 'Online lantern',
            'details' => 'Brass',
            'price' => 80,
            'quantity' => 1,
            'images' => [$png('one.png'), $png('two.png')],
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.request.store.id', Store::query()->where('system_key', 'online-store')->value('id'));

        $product = Product::query()->where('name', 'Online lantern')->sole();
        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertCount(2, $gallery);
        $this->assertTrue((bool) $gallery->get(0)->is_primary);
        $this->assertSame(ProductImagePath::url($gallery->get(0)->image_path), $product->image);
    }

    public function test_direct_addition_validates_the_gallery_limits_formats_and_primary_index(): void
    {
        Storage::fake('public');
        $this->signInPortal($this->createOnlineManager());
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));
        $card = ['name' => 'Rejected card', 'details' => 'Brass', 'price' => 10, 'quantity' => 1];
        $post = fn (array $fields) => $this->post('/api/online-manager/product-requests/direct-add', $card + $fields, ['Accept' => 'application/json']);

        $post(['images' => array_map(fn (int $i) => $png("{$i}.png"), range(1, 6))])->assertUnprocessable()->assertJsonValidationErrors('images');
        $post(['images' => [UploadedFile::fake()->create('anim.gif', 5, 'image/gif')]])->assertUnprocessable();
        $post(['images' => [$png('large.png')->size(5121)]])->assertUnprocessable();
        $post(['images' => [$png('a.png'), $png('b.png')], 'primary_index' => 2])->assertUnprocessable()->assertJsonValidationErrors('primary_index');
        $post([])->assertUnprocessable();
        $this->assertDatabaseCount('products', 0);
        $this->assertDatabaseCount('product_images', 0);
        $this->assertCount(0, Storage::disk('public')->allFiles());

        $existing = $this->createLegacyProduct(Store::query()->where('system_key', 'online-store')->firstOrFail(), amount: 0);
        $this->post('/api/online-manager/product-requests/direct-add', [
            'product_id' => $existing->id,
            'quantity' => 1,
            'images' => [$png('a.png')],
        ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('images');
        $this->assertDatabaseCount('product_images', 0);
    }

    /** #230: product photos come only as `images[]`; the old single `image` field is refused, never dropped. */
    public function test_every_product_request_route_refuses_the_old_single_image_field(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Branch');
        $admin = $this->createAdmin('stores@example.com');
        $onlineManager = $this->createOnlineManager();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));
        $card = ['name' => 'Single photo card', 'details' => 'Brass, 18 cm', 'price' => 120, 'quantity' => 2];
        $json = ['Accept' => 'application/json'];

        $this->signInPortal($branchManager);
        $this->post('/api/store-manager/product-requests', ['type' => 'addition', 'image' => $png('branch.png')] + $card, $json)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $request = $this->post('/api/store-manager/product-requests', ['type' => 'addition', 'images' => [$png('branch.png')]] + $card, $json)
            ->assertCreated()->json('data.request');

        $this->signInPortal($admin);
        $this->post('/api/admin/product-requests/direct-add', ['store_id' => $warehouse->id, 'image' => $png('admin.png')] + $card, $json)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve', 'image' => $png('admin-review.png')], $json)
            ->assertUnprocessable()->assertJsonValidationErrors('image');

        $this->signInPortal($onlineManager);
        $this->post('/api/online-manager/product-requests/direct-add', ['image' => $png('online.png')] + $card, $json)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post('/api/online-manager/product-requests/'.$request['id'].'/review', ['decision' => 'approve', 'image' => $png('online-review.png')], $json)
            ->assertUnprocessable()->assertJsonValidationErrors('image');

        $this->assertDatabaseCount('product_requests', 1);
        $this->assertSame('pending', ProductRequest::query()->findOrFail($request['id'])->status);
        $this->assertDatabaseCount('products', 0);
    }

    public function test_branch_product_table_uses_shared_cards_and_only_its_own_location_balance(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        [, , $otherStore] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $branchProduct = $this->createLegacyProduct($branch, 'Branch ceramic bowl', amount: 40);
        $sharedProduct = $this->createLegacyProduct($otherStore, 'Other branch shared lamp', amount: 70);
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

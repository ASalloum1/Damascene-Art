<?php

namespace Tests\Feature\reviews;

use App\Models\Category;
use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\backoffice\ProductRequestGalleryService;
use App\Services\shared\ProductImageCleanupService;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\SceneGenerationService;
use App\Support\ProductImagePath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductRequestMarketingSceneTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SCENE_SERVICE_URL = 'http://scene.internal:18003';

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.scene.url' => self::SCENE_SERVICE_URL, 'services.scene.api_key' => 'test-scene-key']);
        Http::preventStrayRequests();
    }

    public function test_branch_scene_stays_private_until_an_online_manager_approves_it_with_the_request(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createOnlineManager();

        $this->signInPortal($branchManager);
        $request = $this->submitNewProductRequest();

        $sceneResponse = $this->postJson('/api/store-manager/product-requests/'.$request->id.'/scene', [
            'theme_id' => 'damascus',
        ])->assertOk();

        $sceneUrl = $sceneResponse->json('data.request.proposal.marketing_scene.preview_url');
        $this->assertNotEmpty($sceneUrl);
        $this->assertStringNotContainsString('marketing_scene.path', $sceneResponse->getContent());
        $this->assertCount(0, Storage::disk('public')->allFiles('product-marketing-scenes'));
        $this->assertCount(1, Storage::disk('local')->allFiles('scenes/marketing-drafts'));
        $this->get($sceneUrl)->assertOk()->assertHeader('content-type', 'image/png');

        $this->signInPortal($onlineManager);
        $this->postJson('/api/online-manager/product-requests/'.$request->id.'/review', [
            'decision' => 'approve',
        ])->assertOk()->assertJsonPath('data.request.status', 'approved');

        $this->assertDatabaseCount('product_images', 1);
        $this->assertDatabaseMissing('product_images', ['source' => 'marketing_scene']);
        $this->assertCount(0, Storage::disk('local')->allFiles('scenes/marketing-drafts'));
        $this->assertSame('not_approved', ProductRequest::query()->findOrFail($request->id)->proposal['marketing_scene']['status']);
    }

    public function test_approved_scene_enters_the_customer_product_gallery_once(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [$branchManager] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->submitNewProductRequest();
        $this->postJson('/api/store-manager/product-requests/'.$request->id.'/scene', [
            'theme_id' => 'damascus',
        ])->assertOk();
        $this->postJson('/api/store-manager/product-requests/'.$request->id.'/gallery/scene')->assertOk();

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$request->id.'/review', [
            'decision' => 'approve',
            'approve_scene' => true,
        ])->assertOk();

        $image = ProductImage::query()->where('source_product_request_id', $request->id)->firstOrFail();
        $primary = ProductImage::query()
            ->where('product_id', $image->product_id)
            ->where('is_primary', true)
            ->firstOrFail();
        $this->assertSame(1, ProductImage::query()->where('source_product_request_id', $request->id)->count());
        $this->assertTrue(Storage::disk('public')->exists($image->image_path));
        $this->assertCount(0, Storage::disk('local')->allFiles('scenes/marketing-drafts'));

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.image', ProductImagePath::url($primary->image_path))
            ->assertJsonPath('data.products.0.images.0', ProductImagePath::url($primary->image_path))
            ->assertJsonPath('data.products.0.images.1', ProductImagePath::url($image->image_path));
    }

    public function test_approving_a_scene_with_the_request_adds_it_to_the_proposed_gallery_once(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [$branchManager] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();

        $this->signInPortal($branchManager);
        $request = $this->submitNewProductRequest();
        $this->postJson('/api/store-manager/product-requests/'.$request->id.'/scene', [
            'theme_id' => 'damascus',
        ])->assertOk();

        $this->signInPortal($admin);
        $reviewed = $this->postJson('/api/admin/product-requests/'.$request->id.'/review', [
            'decision' => 'approve',
            'approve_scene' => true,
        ])->assertOk()->assertJsonPath('data.request.status', 'approved')->json('data.request');

        $sceneEntries = array_values(array_filter(
            $reviewed['proposal']['gallery']['entries'],
            fn (array $entry): bool => ($entry['source'] ?? null) === 'marketing_scene',
        ));
        $this->assertCount(1, $sceneEntries);
        $this->assertFalse((bool) $sceneEntries[0]['is_primary']);
        $this->assertSame('approved', ProductRequest::query()->findOrFail($request->id)->proposal['marketing_scene']['status']);

        $scene = ProductImage::query()->where('source', 'marketing_scene')->firstOrFail();
        $this->assertFalse((bool) $scene->is_primary);
        $this->assertSame(2, ProductImage::query()->where('product_id', $scene->product_id)->count());
        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonCount(2, 'data.products.0.images')
            ->assertJsonPath('data.products.0.images.1', ProductImagePath::url($scene->image_path));
    }

    public function test_online_manager_scene_gallery_response_hides_warehouse_stock(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$branchManager] = $this->createStoreManagerWithStore();
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $product = Product::query()->create([
            'name' => 'Warehouse lantern',
            'details' => 'Brass',
            'old_price' => 90,
            'new_price' => 90,
            'amount' => 0,
            'status' => 'active',
        ]);
        DB::table('store_stock_balances')->insert([
            'product_id' => $product->id,
            'store_id' => $warehouse->id,
            'quantity' => 9,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Storage::disk('local')->put('scenes/marketing-drafts/warehouse.png', base64_decode(self::PNG_BASE64));
        $request = ProductRequest::query()->create([
            'type' => 'addition',
            'status' => 'pending',
            'requester_id' => $branchManager->id,
            'requester_name' => 'Warehouse keeper',
            'store_id' => $warehouse->id,
            'product_id' => $product->id,
            'quantity' => 3,
            'proposal' => ['marketing_scene' => [
                'path' => 'scenes/marketing-drafts/warehouse.png',
                'draft_image_id' => '00000000-0000-4000-8000-000000000001',
                'theme_id' => 'damascus',
                'status' => 'pending',
                'generated_by_user_id' => $branchManager->id,
            ]],
        ]);

        $this->signInPortal($this->createOnlineManager());
        $this->postJson('/api/online-manager/product-requests/'.$request->id.'/gallery/scene')
            ->assertOk()
            ->assertJsonPath('data.request.store.id', $warehouse->id)
            ->assertJsonPath('data.request.preview_quantity', null)
            ->assertJsonPath('data.request.impact', null);
    }

    public function test_approval_commits_before_publication_and_a_failed_publication_can_be_retried(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [$branchManager] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createOnlineManager();

        $this->signInPortal($branchManager);
        $request = $this->submitNewProductRequest();
        $this->postJson('/api/store-manager/product-requests/'.$request->id.'/scene', ['theme_id' => 'damascus'])
            ->assertOk();
        $this->postJson('/api/store-manager/product-requests/'.$request->id.'/gallery/scene')->assertOk();
        $this->assertCount(1, Storage::disk('local')->allFiles('scenes/marketing-drafts'));

        $galleryService = app(ProductRequestGalleryService::class);
        $failedPublisher = \Mockery::mock(ProductRequestGalleryService::class, [
            app(ProductImageGalleryService::class),
            app(ProductImageCleanupService::class),
        ])->makePartial();
        $publishAttempts = 0;
        $testTransactionLevel = DB::transactionLevel();
        $failedPublisher->shouldReceive('publish')->twice()->andReturnUsing(function (
            int $requestId,
            User $actor,
        ) use ($request, $galleryService, &$publishAttempts, $testTransactionLevel) {
            $this->assertSame($testTransactionLevel, DB::transactionLevel());
            if ($publishAttempts++ === 0) {
                $this->assertSame('approved', $request->fresh()->status, 'The approval must commit before public publication starts.');

                return $request->fresh();
            }

            return $galleryService->publish($requestId, $actor);
        });
        $this->app->instance(ProductRequestGalleryService::class, $failedPublisher);

        $this->signInPortal($onlineManager);
        $this->postJson('/api/online-manager/product-requests/'.$request->id.'/review', [
            'decision' => 'approve',
            'approve_scene' => true,
        ])->assertOk()
            ->assertJsonPath('data.request.status', 'approved')
            ->assertJsonPath('data.request.proposal.gallery_publication.status', 'approved_pending_publication');

        $this->assertDatabaseCount('product_images', 0);
        $this->assertCount(1, Storage::disk('local')->allFiles('scenes/marketing-drafts'));
        $this->assertCount(0, Storage::disk('public')->allFiles('product-images'));
        $product = Product::query()->findOrFail($request->fresh()->resolved_product_id);
        $this->assertSame((int) $request->id, (int) $product->pending_initial_gallery_request_id);
        $category = Category::query()->firstOrCreate(['name' => 'Publication tests']);
        $product->forceFill(['category_id' => $category->id])->save();

        [$customerUser] = $this->createCustomer();
        $this->signInPortal($customerUser);
        $this->getJson('/api/customers/products')->assertOk()->assertJsonMissing(['id' => $product->id]);
        $this->getJson('/api/customers/search?q=Damascus%20Vase')->assertOk()->assertJsonMissing(['id' => $product->id]);
        $this->postJson('/api/customers/products/details', ['id' => $product->id])->assertNotFound();
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])->assertNotFound();
        $this->assertDatabaseCount('carts', 0);

        $admin = $this->createAdmin('publication-status@example.com');
        $this->signInPortal($admin);
        $this->postJson('/api/admin/products/'.$product->id.'/status', ['status' => 'hidden'])->assertOk();

        $this->signInPortal($onlineManager);
        $this->post('/api/online-manager/products/'.$request->fresh()->resolved_product_id.'/images', [
            'images' => [UploadedFile::fake()->createWithContent('racing-upload.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertStatus(409);
        $this->assertDatabaseCount('product_images', 0);

        $retry = $this->postJson('/api/online-manager/product-requests/'.$request->id.'/review', [
            'decision' => 'approve',
            'approve_scene' => true,
        ])->assertOk();
        $retry->assertJsonPath('data.request.proposal.gallery_publication', null);

        $this->assertDatabaseCount('product_images', 2);
        $this->assertCount(0, Storage::disk('local')->allFiles('scenes/marketing-drafts'));
        $this->assertNull($product->fresh()->pending_initial_gallery_request_id);
        $this->assertSame('hidden', $product->fresh()->status, 'Publication must preserve a staff status change made while the gallery was pending.');
        $this->signInPortal($customerUser);
        $this->getJson('/api/customers/products')->assertOk()->assertJsonMissing(['id' => $product->id]);
        $this->postJson('/api/customers/products/details', ['id' => $product->id])->assertNotFound();
    }

    public function test_a_request_scene_is_generated_from_the_proposed_primary_even_when_it_is_not_first(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [$branchManager] = $this->createStoreManagerWithStore();
        $this->signInPortal($branchManager);
        $png = base64_decode(self::PNG_BASE64);

        $request = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Two-view tray',
            'details' => 'Brass',
            'price' => 90,
            'quantity' => 1,
            'gallery' => json_encode([
                'base_fingerprint' => null,
                'revision' => 0,
                'entries' => [
                    ['new_image_index' => 0, 'is_primary' => false],
                    ['new_image_index' => 1, 'is_primary' => true],
                ],
            ], JSON_THROW_ON_ERROR),
            'images' => [
                UploadedFile::fake()->createWithContent('side.png', $png.'SIDE-VIEW-MARKER'),
                UploadedFile::fake()->createWithContent('front.png', $png.'PRIMARY-VIEW-MARKER'),
            ],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request');

        $this->postJson('/api/store-manager/product-requests/'.$request['id'].'/scene', ['theme_id' => 'damascus'])->assertOk();

        $sent = Http::recorded()->map(fn ($pair) => $pair[0]->body())->implode('');
        $this->assertStringContainsString('PRIMARY-VIEW-MARKER', $sent);
        $this->assertStringNotContainsString('SIDE-VIEW-MARKER', $sent);
    }

    public function test_central_roles_can_generate_and_approve_directly_but_branch_managers_cannot(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Mosaic lamp');

        $this->signInPortal($branchManager);
        $this->post('/api/staff/scene/marketing', [
            'product_id' => $product->id,
            'theme_id' => 'damascus',
            'image' => UploadedFile::fake()->createWithContent('source.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json'])->assertForbidden();

        foreach ([$this->createOnlineManager(), $this->createAdmin('admin-reviewer@example.com')] as $actor) {
            $this->signInPortal($actor);
            $draft = $this->post('/api/staff/scene/marketing', [
                'product_id' => $product->id,
                'theme_id' => 'damascus',
                'image' => UploadedFile::fake()->createWithContent('source.png', base64_decode(self::PNG_BASE64)),
            ], ['Accept' => 'application/json'])->assertOk();

            $sceneId = $draft->json('id');
            $this->get($draft->json('image_url'))->assertOk()->assertHeader('content-type', 'image/png');
            $this->postJson('/api/staff/scene/marketing/'.$sceneId.'/save')->assertOk()->assertJsonPath('ok', true);
            $this->postJson('/api/staff/scene/marketing/'.$sceneId.'/save')->assertOk()->assertJsonPath('ok', true);
        }

        $this->assertDatabaseCount('product_images', 3);
        $this->assertSame(2, ProductImage::query()->where('source', 'marketing_scene')->count());
        // 16.16: each published scene keeps its private original, so it survives losing its gallery copy.
        $this->assertCount(2, Storage::disk('local')->allFiles('scenes/marketing-drafts'));
    }

    public function test_an_existing_card_scene_is_appended_without_promotion_and_a_full_gallery_is_rejected(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Full gallery lamp');
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin('scene-admin@example.com'));
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));
        $this->post('/api/admin/products/'.$product->id.'/images', ['images' => [$png('1.png'), $png('2.png'), $png('3.png'), $png('4.png')]], ['Accept' => 'application/json'])
            ->assertCreated();
        $primaryBefore = $product->fresh()->image;
        $draft = fn () => $this->post('/api/staff/scene/marketing', [
            'product_id' => $product->id,
            'theme_id' => 'damascus',
            'image' => $png('source.png'),
        ], ['Accept' => 'application/json'])->assertOk()->json('id');

        $this->postJson('/api/staff/scene/marketing/'.$draft().'/save')->assertOk();
        $gallery = $this->getJson('/api/admin/products/'.$product->id.'/images')->assertOk()->json('data.images');
        $this->assertCount(5, $gallery);
        $this->assertSame('marketing_scene', $gallery[4]['source']);
        $this->assertFalse($gallery[4]['is_primary']);
        $this->assertSame($primaryBefore, $product->fresh()->image);

        $this->postJson('/api/staff/scene/marketing/'.$draft().'/save')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('images');
        $this->assertSame(5, ProductImage::query()->where('product_id', $product->id)->count());
    }

    public function test_direct_approval_is_committed_before_publication_and_can_be_retried(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Damascus lamp');
        $onlineManager = $this->createOnlineManager();

        $this->signInPortal($onlineManager);
        $draft = $this->post('/api/staff/scene/marketing', [
            'product_id' => $product->id,
            'theme_id' => 'damascus',
            'image' => UploadedFile::fake()->createWithContent('source.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json'])->assertOk();
        $sceneId = $draft->json('id');

        $sceneService = app(SceneGenerationService::class);
        $failedPublisher = \Mockery::mock(SceneGenerationService::class)->makePartial();
        $publishAttempts = 0;
        $testTransactionLevel = DB::transactionLevel();
        $failedPublisher->shouldReceive('publishMarketingDraftImage')->twice()->andReturnUsing(function (
            string $path,
            int $productId,
            User $actor,
            ?int $productRequestId = null,
            ?string $marketingDraftId = null,
        ) use ($sceneId, $sceneService, &$publishAttempts, $testTransactionLevel) {
            $this->assertSame($testTransactionLevel, DB::transactionLevel());
            if ($publishAttempts++ === 0) {
                $this->assertSame('approved', MarketingSceneDraft::query()->findOrFail($sceneId)->status);
                throw new \RuntimeException('Simulated public storage failure.');
            }

            return $sceneService->publishMarketingDraftImage(
                $path,
                $productId,
                $actor,
                productRequestId: $productRequestId,
                marketingDraftId: $marketingDraftId,
            );
        });
        $this->app->instance(SceneGenerationService::class, $failedPublisher);

        $this->postJson('/api/staff/scene/marketing/'.$sceneId.'/save')
            ->assertStatus(503)
            ->assertJsonPath('publication_pending', true);
        $this->assertDatabaseCount('product_images', 0);
        $this->assertDatabaseHas('marketing_scene_drafts', [
            'id' => $sceneId,
            'status' => 'approved',
            'published_at' => null,
        ]);
        $this->assertCount(1, Storage::disk('local')->allFiles('scenes/marketing-drafts'));

        $this->postJson('/api/staff/scene/marketing/'.$sceneId.'/save')->assertOk()->assertJsonPath('ok', true);
        $this->assertDatabaseCount('product_images', 2);
        $this->assertNotNull(MarketingSceneDraft::query()->findOrFail($sceneId)->published_at);
        $this->assertCount(1, Storage::disk('local')->allFiles('scenes/marketing-drafts'));
    }

    private function submitNewProductRequest(): ProductRequest
    {
        $response = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Incense holder',
            'details' => 'Brass and olive wood',
            'price' => 120,
            'quantity' => 2,
            'images' => [UploadedFile::fake()->createWithContent('source.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertCreated();

        return ProductRequest::query()->findOrFail($response->json('data.request.id'));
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

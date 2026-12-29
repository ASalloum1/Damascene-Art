<?php

namespace Tests\Feature\Scene;

use App\Http\Controllers\SceneController;
use App\Models\CustomerSceneEdit;
use App\Models\MarketingSceneDraft;
use App\Models\ProductImage;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\shared\ProductImageCleanupService;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\SceneGenerationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #119 / #93 §3: staff scene generation (branch request route and direct `/marketing`), its
 * limits and failures, the draft lifecycle on rejection, and the customer-edit size cap.
 */
class StaffSceneGenerationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE_URL = 'http://scene.internal:18003';

    private const API_KEY = 'test-scene-secret';

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    /** What a provider quota error could echo, none of which may reach the browser. */
    private const LEAKY_UPSTREAM_BODY = [
        'detail' => 'upstream model error: 429 RESOURCE_EXHAUSTED Quota exceeded for metric generate_content_free_tier key=AIzaLeakyKey http://scene.internal:18003',
    ];

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.scene.url' => self::SERVICE_URL,
            'services.scene.api_key' => self::API_KEY,
            'services.scene.staff_per_minute' => 10,
            'services.scene.staff_per_day' => 100,
        ]);
        Http::preventStrayRequests();
        Storage::fake('public');
        Storage::fake('local');
    }

    // ── What is left, said before the press (#404) ─────────────────

    public function test_the_same_outage_message_on_both_staff_routes_and_both_presses_still_count(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $request = $this->submitNewProductRequest();
        Http::fake(['*' => Http::response(['detail' => 'generation unavailable'], 502)]);
        foreach ([$this->generateDirect(), $this->generateRequestScene($request)] as $answer) {
            $answer->assertServiceUnavailable()->assertExactJson(['error_code' => 'scene.down', 'message' => 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.']);
        }
        Http::assertSentCount(2);
        $this->getJson('/api/staff/scene/allowance')->assertJsonPath('remaining', 98);
    }

    public function test_the_allowance_falls_with_each_picture_and_reaches_nothing_with_the_limit(): void
    {
        $this->freezeSecond();
        config(['services.scene.staff_per_day' => 2]);
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $allowance = fn (): TestResponse => $this->getJson('/api/staff/scene/allowance')->assertOk();

        // Reading it costs nothing.
        $allowance()->assertExactJson(['daily_limit' => 2, 'remaining' => 2, 'resets_at' => null]);
        $allowance()->assertJsonPath('remaining', 2);

        // The branch's requests and the scene page spend the same number.
        $this->generateRequestScene($this->submitNewProductRequest())->assertOk();
        $first = now();
        $allowance()->assertExactJson(['daily_limit' => 2, 'remaining' => 1, 'resets_at' => $first->copy()->addDay()->toISOString()]);
        $this->travel(5)->minutes();
        $this->generateDirect()->assertOk();
        $allowance()->assertExactJson(['daily_limit' => 2, 'remaining' => 0, 'resets_at' => $first->copy()->addDay()->toISOString()]);
        $this->generateDirect()->assertStatus(429);
        $allowance()->assertJsonPath('remaining', 0);

        // The number belongs to the person.
        $this->signInPortal($this->createAdmin());
        $allowance()->assertJsonPath('remaining', 2);
    }

    public function test_customers_do_not_read_the_staff_allowance(): void
    {
        $this->getJson('/api/staff/scene/allowance')->assertUnauthorized();
    }

    // ── Branch request route (path A) ──────────────────────────────

    public function test_branch_scene_generation_is_rate_limited_with_an_arabic_message(): void
    {
        config(['services.scene.staff_per_minute' => 2]);
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $request = $this->submitNewProductRequest();

        $this->generateRequestScene($request)->assertOk();
        $this->generateRequestScene($request)->assertOk();
        $this->generateRequestScene($request)
            ->assertStatus(429)
            ->assertJsonPath('error_code', 'rate_limited')
            ->assertJsonPath('message', 'كثرة المحاولات. حاول مرة أخرى بعد قليل.');

        Http::assertSentCount(2);
    }

    public function test_staff_generation_routes_share_one_budget_per_manager(): void
    {
        config(['services.scene.staff_per_minute' => 2]);
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $request = $this->submitNewProductRequest();

        $this->generateRequestScene($request)->assertOk();
        $this->generateDirect()->assertOk();
        $this->generateDirect()->assertStatus(429)->assertJsonPath('error_code', 'rate_limited');
    }

    /** @return array<string, array{0: \Closure}> */
    public static function upstreamFailures(): array
    {
        return [
            'provider quota (service 502)' => [fn () => Http::response(self::LEAKY_UPSTREAM_BODY, 502)],
            'service overloaded (429)' => [fn () => Http::response(self::LEAKY_UPSTREAM_BODY, 429)],
            'service down' => [fn () => throw new ConnectionException('cURL error 7: Failed to connect to scene.internal port 18003 key=AIzaLeakyKey')],
        ];
    }

    #[DataProvider('upstreamFailures')]
    public function test_branch_scene_failures_are_an_arabic_503_without_leaks(\Closure $failure): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $request = $this->submitNewProductRequest();
        Http::fake(['*' => $failure]);

        $response = $this->generateRequestScene($request)
            ->assertStatus(503)
            ->assertJsonPath('message', SceneController::UNAVAILABLE_MESSAGE);

        $this->assertDoesNotLeak($response);
        $this->assertSame([], Storage::disk('local')->allFiles('scenes/marketing-drafts'));
        $this->assertArrayNotHasKey('marketing_scene', ProductRequest::query()->findOrFail($request->id)->proposal ?? []);
    }

    // ── Direct marketing route (path B) ────────────────────────────

    #[DataProvider('upstreamFailures')]
    public function test_direct_scene_failures_are_an_arabic_503_without_leaks(\Closure $failure): void
    {
        $this->signInPortal($this->createAdmin());
        Http::fake(['*' => $failure]);

        $response = $this->generateDirect()
            ->assertStatus(503)
            ->assertExactJson(['error_code' => 'scene.unavailable', 'message' => SceneController::UNAVAILABLE_MESSAGE]);

        $this->assertDoesNotLeak($response);
        $this->assertSame(0, MarketingSceneDraft::query()->count());
    }

    public function test_direct_generation_rejects_an_unsupported_file_with_an_arabic_422(): void
    {
        $this->signInPortal($this->createAdmin());
        Http::fake();

        $this->generateDirect(['image' => UploadedFile::fake()->createWithContent('notes.txt', 'plain text')])
            ->assertUnprocessable()
            ->assertJsonPath('error_code', 'scene.image_format_invalid')
            ->assertJsonPath('message', 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.');

        Http::assertNothingSent();
    }

    public function test_direct_generation_rejects_an_image_over_10_mb_with_an_arabic_422(): void
    {
        $this->signInPortal($this->createAdmin());
        Http::fake();
        $oversized = UploadedFile::fake()->createWithContent('large.png', base64_decode(self::PNG_BASE64))->size(10241);

        $this->generateDirect(['image' => $oversized])
            ->assertUnprocessable()
            ->assertJsonPath('error_code', 'scene.image_too_large')
            ->assertJsonPath('message', 'حجم الصورة يتجاوز 10 ميجابايت.');

        Http::assertNothingSent();
    }

    public function test_direct_generation_sends_the_photo_the_manager_chose_as_its_source(): void
    {
        $this->signInPortal($this->createAdmin());
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $chosen = base64_decode(self::PNG_BASE64).'chosen-gallery-photo';

        $this->generateDirect([
            'image' => UploadedFile::fake()->createWithContent('scene-source-7.png', $chosen),
            'theme_id' => 'gallery_spotlight',
        ])->assertOk();

        Http::assertSent(function (Request $request) use ($chosen): bool {
            $parts = collect($request->data())->keyBy('name');

            return $request->url() === self::SERVICE_URL.'/marketing'
                && $parts->get('image')['contents'] === $chosen
                && $parts->get('theme_id')['contents'] === 'gallery_spotlight';
        });
    }

    public function test_a_pending_publication_answers_in_arabic_and_its_retries_publish_the_scene_once(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Pending lamp');
        $this->signInPortal($this->createAdmin());
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $draftId = $this->generateDirect(['product_id' => $product->id])->assertOk()->json('id');
        // Public storage refuses the copy, as an outage would.
        $realPublisher = app(SceneGenerationService::class);
        $failingOnce = \Mockery::mock(SceneGenerationService::class)->makePartial();
        $attempts = 0;
        $failingOnce->shouldReceive('publishMarketingDraftImage')->andReturnUsing(function (...$arguments) use ($realPublisher, &$attempts) {
            if ($attempts++ === 0) {
                throw new \RuntimeException('Simulated public storage failure.');
            }

            return $realPublisher->publishMarketingDraftImage(...$arguments);
        });
        $this->app->instance(SceneGenerationService::class, $failingOnce);

        $this->postJson('/api/staff/scene/marketing/'.$draftId.'/save')
            ->assertStatus(503)
            ->assertJsonPath('ok', false)
            ->assertJsonPath('publication_pending', true)
            ->assertJsonPath('error_code', 'scene.publication_pending')
            ->assertJsonPath('message', SceneController::PUBLICATION_PENDING_MESSAGE);
        $this->assertSame('approved', MarketingSceneDraft::query()->findOrFail($draftId)->status);
        $this->assertSame(0, ProductImage::query()->where('product_id', $product->id)->where('source', 'marketing_scene')->count());

        // Storage is back: the retry publishes the same draft, and a repeated save changes nothing.
        $this->postJson('/api/staff/scene/marketing/'.$draftId.'/save')->assertOk()->assertJsonPath('ok', true);
        $this->postJson('/api/staff/scene/marketing/'.$draftId.'/save')->assertOk()->assertJsonPath('ok', true);

        $scenes = ProductImage::query()->where('product_id', $product->id)->where('source', 'marketing_scene')->get();
        $this->assertCount(1, $scenes);
        $this->assertFalse((bool) $scenes->first()->is_primary);
        $this->assertSame(1, ProductImage::query()->where('product_id', $product->id)->where('is_primary', true)->count());
    }

    // ── «توليد المشهد التسويقي» with the product optional (#337) ──

    public function test_admins_and_online_managers_generate_a_product_less_scene_that_no_gallery_receives(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Untouched lamp');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);

        foreach ([$this->createAdmin(), $this->createOnlineManager()] as $staff) {
            $this->signInPortal($staff);
            $response = $this->generateDirect()->assertOk();

            $this->assertSame(['id', 'image_url'], array_keys($response->json()));
            $draft = MarketingSceneDraft::query()->findOrFail($response->json('id'));
            $this->assertSame('pending', $draft->status);
            $this->assertNull($draft->product_id);
            $this->assertSame($staff->id, (int) $draft->user_id);
            $this->get($response->json('image_url'))->assertOk()->assertHeader('content-type', 'image/png');

            // Without a product there is nothing to save it into: refused, and the draft stays pending.
            $this->postJson('/api/staff/scene/marketing/'.$draft->id.'/save')
                ->assertUnprocessable()
                ->assertJsonValidationErrors('product_id');
            $this->assertSame('pending', $draft->fresh()->status);
            $this->flushSession();
        }

        $this->assertSame(0, ProductImage::query()->count());
        $this->assertSame('mosaic-mirror.jpg', $product->fresh()->image);
    }

    public function test_saving_a_scene_generated_from_an_uploaded_photo_appends_only_the_scene_and_keeps_the_primary(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Scene from an upload');
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin());
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));
        $this->post('/api/admin/products/'.$product->id.'/images', ['images' => [$png('1.png'), $png('2.png')]], ['Accept' => 'application/json'])
            ->assertCreated();
        $before = $this->getJson('/api/admin/products/'.$product->id.'/images')->assertOk()->json('data.images');
        $primaryBefore = $product->fresh()->image;
        // A new angle uploaded for the scene only: it must reach the scene service and nowhere else.
        $uploaded = base64_decode(self::PNG_BASE64).'uploaded-for-the-scene-only';

        $draftId = $this->generateDirect([
            'product_id' => $product->id,
            'image' => UploadedFile::fake()->createWithContent('new-angle.png', $uploaded),
        ])->assertOk()->json('id');
        $this->assertSame($product->id, (int) MarketingSceneDraft::query()->findOrFail($draftId)->product_id);
        $this->assertCount(2, $this->getJson('/api/admin/products/'.$product->id.'/images')->json('data.images'));

        $this->postJson('/api/staff/scene/marketing/'.$draftId.'/save')->assertOk()->assertJsonPath('ok', true);

        $after = $this->getJson('/api/admin/products/'.$product->id.'/images')->assertOk()->json('data.images');
        $this->assertCount(3, $after);
        $this->assertSame(array_column($before, 'id'), array_column(array_slice($after, 0, 2), 'id'));
        $this->assertSame('marketing_scene', $after[2]['source']);
        $this->assertFalse($after[2]['is_primary']);
        $this->assertSame($before[0]['id'], collect($after)->firstWhere('is_primary', true)['id']);
        $this->assertSame($primaryBefore, $product->fresh()->image);
        Http::assertSent(fn (Request $request): bool => collect($request->data())->firstWhere('name', 'image')['contents'] === $uploaded);
        foreach (Storage::disk('public')->allFiles() as $file) {
            $this->assertNotSame($uploaded, Storage::disk('public')->get($file), 'The uploaded source reached public storage.');
        }
    }

    public function test_a_full_product_gallery_refuses_the_scene_without_adding_a_photo(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Full gallery bowl');
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin());
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $png = fn (string $name) => UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));
        $fullGallery = array_map(fn (int $index) => $png($index.'.png'), range(1, ProductImageGalleryService::MAX_IMAGES));
        $this->post('/api/admin/products/'.$product->id.'/images', ['images' => $fullGallery], ['Accept' => 'application/json'])
            ->assertCreated();
        $draftId = $this->generateDirect(['product_id' => $product->id])->assertOk()->json('id');

        $this->postJson('/api/staff/scene/marketing/'.$draftId.'/save')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('images');

        $this->assertSame(ProductImageGalleryService::MAX_IMAGES, ProductImage::query()->where('product_id', $product->id)->count());
        $this->assertSame(0, ProductImage::query()->where('source', 'marketing_scene')->count());
    }

    // ── Scene after a photo deletion (#243, owner decision 16.16) ──

    /**
     * Path (a): the original photo, often shot on a chroma background, is deleted once the scene
     * is in the gallery. The scene's gallery copy, its stored file and its preview stay.
     */
    public function test_the_scene_stays_after_the_photo_it_was_generated_from_is_deleted(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Chroma lamp');
        $this->signInPortal($this->createAdmin());
        $original = $this->post('/api/admin/products/'.$product->id.'/images', [
            'images' => [UploadedFile::fake()->createWithContent('chroma.png', base64_decode(self::PNG_BASE64))],
        ], ['Accept' => 'application/json'])->assertSuccessful();
        $originalImage = collect($original->json('data.images'))->firstWhere('source', 'uploaded');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $draft = $this->generateDirect(['product_id' => $product->id])->assertOk()->json();
        $this->postJson('/api/staff/scene/marketing/'.$draft['id'].'/save')->assertOk();
        $scene = ProductImage::query()->where('source_marketing_scene_draft_id', $draft['id'])->sole();

        foreach (ProductImage::query()->where('product_id', $product->id)->where('source', 'uploaded')->pluck('id') as $uploadedId) {
            $this->deleteJson('/api/admin/products/'.$product->id.'/images/'.$uploadedId)->assertOk();
        }
        app(ProductImageCleanupService::class)->drain();

        $this->assertNotNull($originalImage);
        $this->assertFalse(Storage::disk('public')->exists($originalImage['image_path']));
        $this->assertTrue(Storage::disk('public')->exists($scene->fresh()->image_path));
        $this->assertSame([$scene->id], collect($this->getJson('/api/admin/products/'.$product->id.'/images')->assertOk()->json('data.images'))->pluck('id')->all());
        $this->assertSame(base64_decode(self::PNG_BASE64), $this->get($draft['image_url'])->assertOk()->streamedContent());
    }

    /**
     * Path (b): the scene's own gallery copy is deleted. The generated scene stays stored and its
     * preview stays viewable, and saving the draft again returns it to the gallery once.
     */
    public function test_the_scene_stays_viewable_and_can_return_after_its_gallery_copy_is_deleted(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Returning lamp');
        $this->signInPortal($this->createAdmin());
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $draft = $this->generateDirect(['product_id' => $product->id])->assertOk()->json();
        $this->postJson('/api/staff/scene/marketing/'.$draft['id'].'/save')->assertOk();
        $scene = ProductImage::query()->where('source_marketing_scene_draft_id', $draft['id'])->sole();

        $this->deleteJson('/api/admin/products/'.$product->id.'/images/'.$scene->id)->assertOk();
        app(ProductImageCleanupService::class)->drain();
        $this->assertSame(0, ProductImage::query()->where('source_marketing_scene_draft_id', $draft['id'])->count());

        $this->assertSame(base64_decode(self::PNG_BASE64), $this->get($draft['image_url'])->assertOk()->streamedContent());

        $this->postJson('/api/staff/scene/marketing/'.$draft['id'].'/save')->assertOk()->assertJsonPath('ok', true);
        $this->postJson('/api/staff/scene/marketing/'.$draft['id'].'/save')->assertOk()->assertJsonPath('ok', true);
        $again = ProductImage::query()->where('source_marketing_scene_draft_id', $draft['id'])->sole();
        $this->assertNotSame($scene->id, $again->id);
        $this->assertFalse((bool) $again->is_primary);
        $this->assertTrue(Storage::disk('public')->exists($again->image_path));
        $this->assertSame(base64_decode(self::PNG_BASE64), $this->get($draft['image_url'])->assertOk()->streamedContent());
    }

    // ── Draft lifecycle (ADR 0011) ─────────────────────────────────

    public function test_rejecting_a_request_deletes_its_private_scene_draft(): void
    {
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);
        $request = $this->submitNewProductRequest();
        $previewUrl = $this->generateRequestScene($request)->assertOk()->json('data.request.proposal.marketing_scene.preview_url');
        $this->assertCount(1, Storage::disk('local')->allFiles('scenes/marketing-drafts'));

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request->id.'/review', [
            'decision' => 'reject',
            'rejection_reason' => 'الصورة غير واضحة',
        ])->assertOk()->assertJsonPath('data.request.status', 'rejected');

        $this->assertSame([], Storage::disk('local')->allFiles('scenes/marketing-drafts'));
        $this->assertSame('rejected', ProductRequest::query()->findOrFail($request->id)->proposal['marketing_scene']['status']);
        $this->assertSame(0, ProductImage::query()->where('source', 'marketing_scene')->count());
        $this->get($previewUrl)->assertNotFound();
    }

    public function test_approving_without_the_scene_deletes_the_private_draft_and_never_publishes_it(): void
    {
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $target = $this->createProduct($store, 'Existing mirror');
        $this->signInPortal($manager);
        $request = $this->submitNewProductRequest();
        $this->generateRequestScene($request)->assertOk();

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request->id.'/review', [
            'decision' => 'link',
            'linked_product_id' => $target->id,
            'approve_scene' => false,
        ])->assertOk()->assertJsonPath('data.request.status', 'linked');

        $this->assertSame([], Storage::disk('local')->allFiles('scenes/marketing-drafts'));
        $this->assertSame('not_approved', ProductRequest::query()->findOrFail($request->id)->proposal['marketing_scene']['status']);
        $this->assertSame(0, ProductImage::query()->where('product_id', $target->id)->where('source', 'marketing_scene')->count());
        $this->assertSame(0, ProductImage::query()->where('source_product_request_id', $request->id)->count());
        $this->assertSame([], Storage::disk('public')->allFiles('product-marketing-scenes'));
    }

    // ── Customer editor (path C) ───────────────────────────────────

    public function test_a_customer_edit_larger_than_the_output_cap_is_not_stored(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        // PNG signature + padding: sniffed as image/png, just over the 2 MB customer-edit output cap.
        $tooLarge = base64_decode(self::PNG_BASE64).str_repeat("\0", 2048 * 1024);
        Http::fake(['*' => Http::response(['image_base64' => base64_encode($tooLarge), 'image_mime' => 'image/png'])]);

        $this->post('/api/customers/scene/customer-edit', [
            'image' => UploadedFile::fake()->createWithContent('table.png', base64_decode(self::PNG_BASE64)),
            'prompt' => 'ضع الطاولة في صالون دمشقي',
            'source_type' => 'upload',
        ], ['Accept' => 'application/json'])
            ->assertStatus(503)
            ->assertJsonPath('message', SceneController::UNAVAILABLE_MESSAGE);

        $this->assertSame(0, CustomerSceneEdit::query()->count());
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_managers_are_refused_at_customer_login_and_their_staff_session_cannot_edit_scenes(): void
    {
        [$storeManager] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createOnlineManager();
        Http::fake();

        foreach ([$storeManager, $onlineManager] as $manager) {
            $this->withHeader('Origin', 'http://localhost');
            $bootstrap = $this->get('/sanctum/customers/csrf-cookie');
            $this->withUnencryptedCookie('damascene_customer_session', $bootstrap->getCookie('damascene_customer_session', false)->getValue())->withCredentials();
            $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-CUSTOMER', false)->getValue());
            // The customer login page shows «هذا الحساب مخصّص لمدخل المدراء.» for this code (sign-in/words/auth.ts).
            $this->postJson('/api/customers/login', ['email' => $manager->email, 'password' => 'password123'])
                ->assertForbidden()
                ->assertJsonPath('code', 'wrong_portal')
                ->assertJsonPath('login_url', '/staff/login');

            $this->signInPortal($manager);
            $this->post('/api/customers/scene/customer-edit', [
                'image' => UploadedFile::fake()->createWithContent('table.png', base64_decode(self::PNG_BASE64)),
                'prompt' => 'تعديل',
                'source_type' => 'upload',
            ], ['Accept' => 'application/json'])->assertUnauthorized();
            $this->flushSession();
        }

        Http::assertNothingSent();
    }

    // ── Helpers ───────────────────────────────────────────────────

    private function assertDoesNotLeak(TestResponse $response): void
    {
        $body = $response->getContent();
        foreach (['AIzaLeakyKey', self::API_KEY, 'scene.internal', '18003', 'RESOURCE_EXHAUSTED', 'Quota', 'quota'] as $secret) {
            $this->assertStringNotContainsString($secret, $body);
        }
    }

    private function generateRequestScene(ProductRequest $request): TestResponse
    {
        return $this->postJson('/api/store-manager/product-requests/'.$request->id.'/scene', ['theme_id' => 'old_damascus_wall']);
    }

    private function generateDirect(array $overrides = []): TestResponse
    {
        return $this->post('/api/staff/scene/marketing', $overrides + [
            'theme_id' => 'old_damascus_wall',
            'image' => UploadedFile::fake()->createWithContent('source.png', base64_decode(self::PNG_BASE64)),
        ], ['Accept' => 'application/json']);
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
            'last_name' => 'Manager',
            'email' => 'online-staff-scene@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

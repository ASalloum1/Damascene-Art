<?php

namespace Tests\Feature\Scene;

use App\Http\Controllers\SceneController;
use App\Models\CustomerSceneEdit;
use App\Models\MarketingSceneDraft;
use App\Models\ProductImage;
use App\Services\shared\SceneGenerationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class SceneProxyTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE_URL = 'http://scene.internal:18003';

    private const API_KEY = 'test-scene-secret';

    /** An 8x8 PNG; the test environment has no GD, so UploadedFile::fake()->image() is unavailable. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    /** An 8x8 JPEG: what the lite model actually returns, although the service labels it image/png. */
    private const JPEG_BASE64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCzRRRXAdZ//9k=';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.scene.url' => self::SERVICE_URL,
            'services.scene.api_key' => self::API_KEY,
            'services.scene.customer_edit_per_minute' => 5,
            'services.scene.customer_edit_per_day' => 30,
        ]);

        Http::preventStrayRequests();
        Storage::fake('public');
    }

    public function test_themes_are_passed_through_with_the_api_key(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        Http::fake([
            self::SERVICE_URL.'/themes' => Http::response(['themes' => [
                ['id' => 'old_damascus_wall', 'name_en' => 'Old Damascus Wall', 'name_ar' => 'جدار دمشقي عتيق'],
                ['id' => 'polished_marble', 'name_en' => 'Polished Marble', 'name_ar' => 'رخام مصقول'],
            ]]),
        ]);

        $this->getJson('/api/customers/scene/themes')
            ->assertOk()
            ->assertExactJson(['themes' => [
                ['id' => 'old_damascus_wall', 'name_en' => 'Old Damascus Wall', 'name_ar' => 'جدار دمشقي عتيق'],
                ['id' => 'polished_marble', 'name_en' => 'Polished Marble', 'name_ar' => 'رخام مصقول'],
            ]]);

        Http::assertSent(fn (Request $request): bool => $request->url() === self::SERVICE_URL.'/themes'
            && $request->method() === 'GET'
            && $request->hasHeader('X-API-Key', self::API_KEY));
    }

    public function test_customer_session_accesses_the_scoped_scene_themes_route(): void
    {
        [$user] = $this->createCustomer();
        $this->bootstrapCustomerCsrf();
        $login = $this->postJson('/api/customers/login', [
            'email' => $user->email, 'password' => 'password123',
        ])->assertOk();
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        Http::fake([self::SERVICE_URL.'/themes' => Http::response(['themes' => []])]);
        $this->getJson('/api/customers/scene/themes')->assertOk()->assertExactJson(['themes' => []]);
    }

    public function test_staff_session_accesses_scoped_scene_themes_without_customer_access(): void
    {
        $user = $this->createAdmin();
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/staff/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie('damascene_staff_session', $bootstrap->getCookie('damascene_staff_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-STAFF', false)->getValue());
        $login = $this->postJson('/api/staff/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();
        $this->withUnencryptedCookie('damascene_staff_session', $login->getCookie('damascene_staff_session', false)->getValue());
        Http::fake([self::SERVICE_URL.'/themes' => Http::response(['themes' => []])]);
        $this->getJson('/api/staff/scene/themes')->assertOk()->assertExactJson(['themes' => []]);
    }

    public function test_staff_scene_rejects_customer_and_scan_credentials(): void
    {
        [$customer] = $this->createCustomer();
        $this->signInPortal($customer)->getJson('/api/staff/scene/themes')->assertUnauthorized();
        [$manager] = $this->createStoreManagerWithStore();
        auth()->forgetGuards();
        $this->withToken($manager->createToken('scanner', ['pos:scan'])->plainTextToken)
            ->getJson('/api/staff/scene/themes')->assertForbidden();
        // #131: a branch manager drafts only product-less add-window scenes, never one for a saved card.
        $this->signInPortal($manager)->postJson('/api/staff/scene/marketing', ['product_id' => 1])->assertForbidden();
    }

    /** #337: the staff marketing scene routes refuse a guest and a customer, and their refusal changes nothing. */
    public function test_staff_marketing_scene_routes_refuse_guests_and_customers_without_side_effects(): void
    {
        Storage::fake('local');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Guarded lamp');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $this->signInPortal($this->createAdmin());
        $draftId = $this->post('/api/staff/scene/marketing', $this->marketingPayload(['product_id' => $product->id]), ['Accept' => 'application/json'])
            ->assertOk()->json('id');
        [$customer] = $this->createCustomer();

        foreach (['guest' => null, 'customer' => $customer] as $who => $user) {
            if ($user) {
                $this->signInPortal($user);
            } else {
                $this->defaultCookies = [];
                $this->unencryptedCookies = [];
                $this->withoutHeader('X-XSRF-TOKEN');
                auth()->forgetGuards();
            }
            $this->getJson('/api/staff/scene/themes')->assertUnauthorized();
            $this->post('/api/staff/scene/marketing', $this->marketingPayload(), ['Accept' => 'application/json'])->assertUnauthorized();
            $this->post('/api/staff/scene/marketing', $this->marketingPayload(['product_id' => $product->id]), ['Accept' => 'application/json'])->assertUnauthorized();
            $this->postJson('/api/staff/scene/marketing/'.$draftId.'/save')->assertUnauthorized();
        }

        $this->assertSame(1, MarketingSceneDraft::query()->count(), 'A refused request created a draft.');
        $this->assertSame('pending', MarketingSceneDraft::query()->findOrFail($draftId)->status);
        $this->assertSame(0, ProductImage::query()->where('product_id', $product->id)->count());
        Http::assertSentCount(1);
    }

    /** #337: a branch manager cannot draft a scene for a saved card or save another staff member's scene. */
    public function test_a_branch_manager_cannot_draft_or_save_a_scene_for_a_saved_card(): void
    {
        Storage::fake('local');
        [$branchManager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Branch lamp');
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64])]);
        $this->signInPortal($this->createAdmin());
        $draftId = $this->post('/api/staff/scene/marketing', $this->marketingPayload(['product_id' => $product->id]), ['Accept' => 'application/json'])
            ->assertOk()->json('id');

        $this->signInPortal($branchManager);
        $this->post('/api/staff/scene/marketing', $this->marketingPayload(['product_id' => $product->id]), ['Accept' => 'application/json'])
            ->assertForbidden();
        $this->postJson('/api/staff/scene/marketing/'.$draftId.'/save')->assertForbidden();

        $this->assertSame(1, MarketingSceneDraft::query()->count(), 'The refused generation created a draft.');
        $this->assertSame('pending', MarketingSceneDraft::query()->findOrFail($draftId)->status);
        $this->assertSame(0, ProductImage::query()->where('product_id', $product->id)->count());
        Http::assertSentCount(1);
    }

    public function test_customer_session_can_submit_a_scoped_scene_edit(): void
    {
        [$user, $customer] = $this->createCustomer();
        $this->bootstrapCustomerCsrf();
        $login = $this->postJson('/api/customers/login', [
            'email' => $user->email, 'password' => 'password123',
        ])->assertOk();
        $this->withUnencryptedCookie('damascene_customer_session', $login->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie('XSRF-CUSTOMER', false)->getValue());
        Http::fake([self::SERVICE_URL.'/customer-edit' => Http::response([
            'image_base64' => self::JPEG_BASE64, 'image_mime' => 'image/png',
            'input_tokens' => 1, 'output_tokens' => 1, 'model' => 'test-model',
        ])]);

        $response = $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])->assertOk();
        $this->assertSame($customer->id, CustomerSceneEdit::query()->findOrFail($response->json('id'))->customer_id);
    }

    public function test_themes_are_open_to_store_managers_for_the_marketing_pages(): void
    {
        [$user] = $this->createStoreManagerWithStore();
        $this->signInPortal($user);

        Http::fake([self::SERVICE_URL.'/themes' => Http::response(['themes' => []])]);

        $this->getJson('/api/staff/scene/themes')->assertOk()->assertExactJson(['themes' => []]);
    }

    public function test_scene_routes_require_login(): void
    {
        Http::fake();

        $this->getJson('/api/customers/scene/themes')->assertUnauthorized();
        $this->post('/api/customers/scene/customer-edit', [], ['Accept' => 'application/json'])->assertUnauthorized();
        $this->postJson('/api/customers/scene/customer-edit/1/used-in-order')->assertUnauthorized();

        Http::assertNothingSent();
    }

    public function test_staff_cookie_does_not_authenticate_customer_scene_routes(): void
    {
        [$user] = $this->createStoreManagerWithStore();
        $this->signInPortal($user);
        Http::fake();

        $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])
            ->assertUnauthorized();

        Http::assertNothingSent();
    }

    public function test_customer_edit_is_stored_and_returns_only_id_and_url(): void
    {
        [$user, $customer] = $this->createCustomer();
        $this->signInPortal($user);

        Http::fake([
            self::SERVICE_URL.'/customer-edit' => Http::response([
                'image_base64' => self::JPEG_BASE64,
                'image_mime' => 'image/png',
                'input_tokens' => 1274,
                'output_tokens' => 1439,
                'model' => 'gemini-3.1-flash-lite-image',
            ]),
        ]);

        $response = $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])
            ->assertOk();

        $this->assertSame(['id', 'image_url'], array_keys($response->json()));

        $scene = CustomerSceneEdit::query()->sole();
        $this->assertSame($response->json('id'), $scene->id);
        $this->assertSame($customer->id, $scene->customer_id);
        $this->assertSame('ضع الطاولة في صالون دمشقي', $scene->prompt);
        $this->assertSame('upload', $scene->source_type);
        $this->assertNull($scene->source_product_id);
        $this->assertSame('gemini-3.1-flash-lite-image', $scene->model);
        $this->assertSame(1439, $scene->output_tokens);
        $this->assertFalse($scene->used_in_order);

        // Stored as .jpg because the bytes are JPEG, whatever the label says.
        $this->assertStringStartsWith(SceneGenerationService::STORAGE_DIRECTORY.'/', $scene->image_path);
        $this->assertStringEndsWith('.jpg', $scene->image_path);
        Storage::disk('public')->assertExists($scene->image_path);
        $this->assertSame(base64_decode(self::JPEG_BASE64), Storage::disk('public')->get($scene->image_path));
        $this->assertSame(Storage::disk('public')->url($scene->image_path), $response->json('image_url'));

        Http::assertSent(function (Request $request): bool {
            $parts = collect($request->data())->keyBy('name');

            return $request->url() === self::SERVICE_URL.'/customer-edit'
                && $request->method() === 'POST'
                && $request->isMultipart()
                && $request->hasHeader('X-API-Key', self::API_KEY)
                && $parts->get('prompt')['contents'] === 'ضع الطاولة في صالون دمشقي'
                && $parts->get('image')['contents'] === base64_decode(self::PNG_BASE64)
                && ($parts->get('image')['headers']['Content-Type'] ?? null) === 'image/png'
                && ! $parts->has('source_type');
        });
    }

    public function test_catalog_source_records_the_product(): void
    {
        [$user] = $this->createCustomer();
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $this->signInPortal($user);

        Http::fake([
            self::SERVICE_URL.'/customer-edit' => Http::response(['image_base64' => self::PNG_BASE64, 'model' => 'm']),
        ]);

        $this->post('/api/customers/scene/customer-edit', $this->validPayload([
            'source_type' => 'catalog',
            'source_product_id' => (string) $product->id,
        ]), ['Accept' => 'application/json'])->assertOk();

        $scene = CustomerSceneEdit::query()->sole();
        $this->assertSame($product->id, $scene->source_product_id);
        $this->assertStringEndsWith('.png', $scene->image_path);
    }

    public function test_catalog_source_refuses_a_product_customers_cannot_see(): void
    {
        [$user] = $this->createCustomer();
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->category->update(['is_active' => false]);
        $this->signInPortal($user);
        Http::fake();

        $this->post('/api/customers/scene/customer-edit', $this->validPayload([
            'source_type' => 'catalog',
            'source_product_id' => (string) $product->id,
        ]), ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('source_product_id')
            ->assertJsonPath('message', 'المنتج المختار غير موجود.');

        Http::assertNothingSent();
        $this->assertDatabaseCount('customer_scene_edits', 0);
    }

    public function test_service_down_returns_arabic_503_without_leaking_details(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        Http::fake(fn () => throw new ConnectionException('cURL error 7: Failed to connect to scene.internal port 18003'));

        $edit = $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json']);
        $themes = $this->getJson('/api/customers/scene/themes');

        foreach ([$edit, $themes] as $response) {
            $response->assertStatus(503)->assertExactJson([
                'error_code' => 'scene.unavailable',
                'message' => SceneController::UNAVAILABLE_MESSAGE,
            ]);
            $this->assertStringNotContainsString('scene.internal', $response->getContent());
            $this->assertStringNotContainsString(self::API_KEY, $response->getContent());
        }

        $this->assertSame(0, CustomerSceneEdit::query()->count());
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_an_outage_has_one_neutral_answer_and_spends_nothing(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        Http::fake(['*' => Http::response(['detail' => 'generation unavailable'], 502)]);
        $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])
            ->assertServiceUnavailable()->assertExactJson(['error_code' => 'scene.down', 'message' => 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.']);
        Http::assertSentCount(1);
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 30);
    }

    public function test_upstream_model_error_returns_503(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        Http::fake([
            self::SERVICE_URL.'/customer-edit' => Http::response(['detail' => 'upstream model error: 429 RESOURCE_EXHAUSTED'], 502),
        ]);

        $response = $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])
            ->assertStatus(503)
            ->assertJsonPath('error_code', 'scene.unavailable');

        $this->assertStringNotContainsString('RESOURCE_EXHAUSTED', $response->getContent());
        $this->assertSame(0, CustomerSceneEdit::query()->count());
    }

    public function test_response_without_a_valid_image_returns_503(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        Http::fake([
            self::SERVICE_URL.'/customer-edit' => Http::response(['image_base64' => base64_encode('not an image')]),
        ]);

        $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])
            ->assertStatus(503);

        $this->assertSame(0, CustomerSceneEdit::query()->count());
    }

    public function test_missing_service_url_returns_503_without_calling_out(): void
    {
        config(['services.scene.url' => '']);
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        Http::fake();

        $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])
            ->assertStatus(503);

        Http::assertNothingSent();
    }

    public function test_invalid_upload_returns_422_with_arabic_message(): void
    {
        // Failed validations count toward the throttle too; lift it for the loop.
        config(['services.scene.customer_edit_per_minute' => 100]);
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        Http::fake();

        $cases = [
            'missing image' => [['image' => null], 'image'],
            'not an image' => [['image' => UploadedFile::fake()->createWithContent('notes.txt', 'hello')], 'image'],
            'too large' => [['image' => UploadedFile::fake()->create('big.png', 10241, 'image/png')], 'image'],
            'empty prompt' => [['prompt' => ''], 'prompt'],
            'long prompt' => [['prompt' => str_repeat('م', 1001)], 'prompt'],
            'bad source' => [['source_type' => 'camera'], 'source_type'],
            'catalog without product' => [['source_type' => 'catalog'], 'source_product_id'],
            'unknown product' => [['source_type' => 'catalog', 'source_product_id' => '999'], 'source_product_id'],
        ];

        foreach ($cases as $name => [$overrides, $field]) {
            $payload = array_filter($this->validPayload($overrides), fn ($value) => $value !== null);

            $response = $this->post('/api/customers/scene/customer-edit', $payload, ['Accept' => 'application/json']);

            $response->assertStatus(422)
                ->assertJsonPath('error_code', 'validation')
                ->assertJsonValidationErrors([$field]);
            $this->assertMatchesRegularExpression('/\p{Arabic}/u', (string) $response->json('message'), $name);
        }

        Http::assertNothingSent();
    }

    public function test_customer_edit_is_throttled_per_customer(): void
    {
        config(['services.scene.customer_edit_per_minute' => 2]);
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        Http::fake([
            self::SERVICE_URL.'/customer-edit' => Http::response(['image_base64' => self::PNG_BASE64, 'model' => 'm']),
        ]);

        $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])->assertOk();
        $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])->assertOk();

        $this->post('/api/customers/scene/customer-edit', $this->validPayload(), ['Accept' => 'application/json'])
            ->assertStatus(429)
            ->assertJsonPath('error_code', 'rate_limited')
            ->assertHeader('Retry-After');

        Http::assertSentCount(2);
    }

    public function test_used_in_order_marks_the_scene_and_is_idempotent(): void
    {
        [$user, $customer] = $this->createCustomer();
        $this->signInPortal($user);
        $scene = $this->createScene($customer->id);

        $this->postJson("/api/customers/scene/customer-edit/{$scene->id}/used-in-order")
            ->assertOk()
            ->assertExactJson(['ok' => true]);

        $scene->refresh();
        $this->assertTrue($scene->used_in_order);
        $markedAt = $scene->used_in_order_at;
        $this->assertNotNull($markedAt);

        $this->travel(5)->minutes();

        $this->postJson("/api/customers/scene/customer-edit/{$scene->id}/used-in-order")
            ->assertOk()
            ->assertExactJson(['ok' => true]);

        $this->assertEquals($markedAt, $scene->refresh()->used_in_order_at);
    }

    public function test_used_in_order_cannot_touch_another_customers_scene(): void
    {
        [, $owner] = $this->createCustomer('owner@example.com');
        [$other] = $this->createCustomer('other@example.com');
        $scene = $this->createScene($owner->id);
        $this->signInPortal($other);

        $this->postJson("/api/customers/scene/customer-edit/{$scene->id}/used-in-order")
            ->assertNotFound()
            ->assertJsonPath('error_code', 'not_found');

        $this->assertFalse($scene->refresh()->used_in_order);
        $this->postJson('/api/customers/scene/customer-edit/abc/used-in-order')->assertNotFound();
    }

    public function test_previous_generations_are_the_customers_latest_three_newest_first(): void
    {
        [$user, $customer] = $this->createCustomer();
        $this->signInPortal($user);
        $scenes = collect(['أول', 'ثان', 'ثالث', 'رابع'])->map(fn (string $prompt): CustomerSceneEdit => $this->createScene($customer->id, [
            'prompt' => "مشهد {$prompt}",
            'image_path' => SceneGenerationService::STORAGE_DIRECTORY."/{$prompt}.jpg",
            'model' => 'gemini-3.1-flash-lite-image',
            'input_tokens' => 1274,
            'output_tokens' => 1439,
        ]));

        $response = $this->getJson('/api/customers/scene/customer-edits')->assertOk();

        $this->assertSame(['edits', 'allowance'], array_keys($response->json()));
        $this->assertSame([
            [
                'id' => $scenes[3]->id,
                'image_url' => Storage::disk('public')->url(SceneGenerationService::STORAGE_DIRECTORY.'/رابع.jpg'),
                'prompt' => 'مشهد رابع',
                'product_id' => null,
            ],
            [
                'id' => $scenes[2]->id,
                'image_url' => Storage::disk('public')->url(SceneGenerationService::STORAGE_DIRECTORY.'/ثالث.jpg'),
                'prompt' => 'مشهد ثالث',
                'product_id' => null,
            ],
            [
                'id' => $scenes[1]->id,
                'image_url' => Storage::disk('public')->url(SceneGenerationService::STORAGE_DIRECTORY.'/ثان.jpg'),
                'prompt' => 'مشهد ثان',
                'product_id' => null,
            ],
        ], $response->json('edits'));
        // Three is a display limit: the oldest edit stays saved (it may back a custom order).
        $this->assertTrue(CustomerSceneEdit::query()->whereKey($scenes[0]->id)->exists());
    }

    public function test_previous_generations_skip_an_edit_whose_image_is_gone(): void
    {
        [$user, $customer] = $this->createCustomer();
        $this->signInPortal($user);
        [$oldest, $older, $lost, $newest] = collect(['أول', 'ثان', 'ثالث', 'رابع'])
            ->map(fn (string $prompt): CustomerSceneEdit => $this->createScene($customer->id, [
                'prompt' => "مشهد {$prompt}",
                'image_path' => SceneGenerationService::STORAGE_DIRECTORY."/{$prompt}.jpg",
            ]))
            ->all();
        Storage::disk('public')->delete($lost->image_path);

        $response = $this->getJson('/api/customers/scene/customer-edits')->assertOk();

        // A lost image would be a broken thumbnail, so the next older edit takes its place.
        $edits = $response->json('edits');
        $this->assertTrue(array_is_list($edits), 'The editor reads edits only as a JSON array.');
        $this->assertSame([$newest->id, $older->id, $oldest->id], array_column($edits, 'id'));
    }

    public function test_previous_generations_never_include_another_customers_edits(): void
    {
        [, $someoneElse] = $this->createCustomer('someone-else@example.com');
        [$viewer, $viewerCustomer] = $this->createCustomer('viewer@example.com');
        $viewersEdit = $this->createScene($viewerCustomer->id, ['prompt' => 'مشهدي']);
        $this->createScene($someoneElse->id, ['prompt' => 'مشهد غيري']);
        $this->signInPortal($viewer);

        $this->getJson('/api/customers/scene/customer-edits')
            ->assertOk()
            ->assertJsonCount(1, 'edits')
            ->assertJsonPath('edits.0.id', $viewersEdit->id)
            ->assertJsonPath('edits.0.prompt', 'مشهدي');
    }

    public function test_previous_generations_have_a_configurable_per_customer_limit(): void
    {
        config(['services.scene.customer_edit_list_per_minute' => 2]);
        [$user] = $this->createCustomer('first@example.com');
        [$otherUser] = $this->createCustomer('second@example.com');
        $this->signInPortal($user);

        $this->getJson('/api/customers/scene/customer-edits')->assertOk();
        $this->getJson('/api/customers/scene/customer-edits')->assertOk();
        $this->getJson('/api/customers/scene/customer-edits')
            ->assertStatus(429)
            ->assertHeader('Retry-After');

        // Another customer's reads have a budget of their own.
        $this->signInPortal($otherUser);
        $this->getJson('/api/customers/scene/customer-edits')->assertOk();
    }

    public function test_previous_generations_require_a_customer_session(): void
    {
        [, $customer] = $this->createCustomer();
        $this->createScene($customer->id);

        $this->getJson('/api/customers/scene/customer-edits')->assertUnauthorized();

        [$staff] = $this->createStoreManagerWithStore();
        $this->signInPortal($staff);
        $this->getJson('/api/customers/scene/customer-edits')->assertUnauthorized();
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function validPayload(array $overrides = []): array
    {
        return array_merge([
            'image' => UploadedFile::fake()->createWithContent('table.png', base64_decode(self::PNG_BASE64)),
            'prompt' => 'ضع الطاولة في صالون دمشقي',
            'source_type' => 'upload',
        ], $overrides);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function marketingPayload(array $overrides = []): array
    {
        return $overrides + [
            'theme_id' => 'old_damascus_wall',
            'image' => UploadedFile::fake()->createWithContent('source.png', base64_decode(self::PNG_BASE64)),
        ];
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function createScene(int $customerId, array $attributes = []): CustomerSceneEdit
    {
        $scene = CustomerSceneEdit::query()->create([
            'customer_id' => $customerId,
            'image_path' => SceneGenerationService::STORAGE_DIRECTORY.'/existing.jpg',
            'prompt' => 'مشهد',
            'source_type' => 'upload',
            ...$attributes,
        ]);
        Storage::disk('public')->put($scene->image_path, base64_decode(self::JPEG_BASE64));

        return $scene;
    }
}

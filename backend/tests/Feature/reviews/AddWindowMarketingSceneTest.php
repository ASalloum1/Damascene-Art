<?php

namespace Tests\Feature\reviews;

use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\shared\SceneGenerationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * «مشهد تسويقي» in add windows (#131): a scene is generated before the product or request exists,
 * as a product-less draft owned by the staff member, and enters the gallery only when the window's
 * submission references it.
 */
class AddWindowMarketingSceneTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.scene.url' => 'http://scene.internal:18003']);
        Http::preventStrayRequests();
        Http::fake(['*' => Http::response(['image_base64' => self::PNG_BASE64], 200)]);
        Storage::fake('public');
        Storage::fake('local');
    }

    public function test_a_store_manager_generates_a_product_less_scene_draft_that_cannot_be_published_directly(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();

        $this->signInPortal($branchManager);
        $draft = $this->generateDraft();
        $this->get($draft['image_url'])->assertOk()->assertHeader('content-type', 'image/png');
        $this->assertDatabaseHas('marketing_scene_drafts', ['id' => $draft['id'], 'product_id' => null, 'status' => 'pending']);
        $this->postJson('/api/staff/scene/marketing/'.$draft['id'].'/save')->assertForbidden();

        $this->signInPortal($this->createAdmin());
        $adminDraft = $this->generateDraft();
        $this->postJson('/api/staff/scene/marketing/'.$adminDraft['id'].'/save')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('product_id');
        $this->assertSame('pending', MarketingSceneDraft::query()->findOrFail($adminDraft['id'])->status);
        $this->assertDatabaseCount('product_images', 0);
    }

    public function test_a_branch_add_request_carries_the_added_scene_in_its_proposed_gallery_until_review(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        [$otherManager] = $this->createStoreManagerWithStore('other-branch@example.com', 'Other branch');

        $this->signInPortal($otherManager);
        $foreignDraft = $this->generateDraft();

        $this->signInPortal($branchManager);
        $draft = $this->generateDraft();
        $manifest = fn (string $sceneId) => json_encode(['base_fingerprint' => null, 'revision' => 0, 'entries' => [
            ['new_image_index' => 0, 'is_primary' => false, 'removed' => false],
            ['draft_image_id' => $sceneId, 'is_primary' => false, 'removed' => false],
            ['new_image_index' => 1, 'is_primary' => true, 'removed' => false],
        ]]);
        $submit = fn (string $sceneId) => $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Scene lantern',
            'details' => 'Brass',
            'price' => 90,
            'quantity' => 1,
            'images' => [$this->png('front.png'), $this->png('side.png')],
            'gallery' => $manifest($sceneId),
            'scene_draft_id' => $sceneId,
        ], ['Accept' => 'application/json']);

        $submit($foreignDraft['id'])->assertUnprocessable()->assertJsonValidationErrors('scene_draft_id');
        $this->assertSame('pending', MarketingSceneDraft::query()->findOrFail($foreignDraft['id'])->status);

        $response = $submit($draft['id'])->assertCreated();
        $entries = $response->json('data.request.proposal.gallery.entries');
        $this->assertSame(['uploaded', 'marketing_scene', 'uploaded'], array_column($entries, 'source'));
        $this->assertSame([false, false, true], array_column($entries, 'is_primary'));
        $this->assertSame('attached', MarketingSceneDraft::query()->findOrFail($draft['id'])->status);
        $this->assertDatabaseCount('product_images', 0);
        $this->assertCount(0, Storage::disk('public')->allFiles());

        $submit($draft['id'])->assertUnprocessable()->assertJsonValidationErrors('scene_draft_id');

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$response->json('data.request.id').'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        $product = Product::query()->where('name', 'Scene lantern')->sole();
        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertSame(['uploaded', 'marketing_scene', 'uploaded'], $gallery->pluck('source')->all());
        $this->assertSame([false, false, true], $gallery->pluck('is_primary')->map(fn ($value): bool => (bool) $value)->all());
        foreach ($gallery as $image) {
            Storage::disk('public')->assertExists($image->image_path);
        }
    }

    public function test_a_branch_edit_request_proposes_the_scene_beside_the_saved_gallery(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Saved tray');
        $this->signInPortal($this->createAdmin());
        $this->post('/api/admin/products/'.$product->id.'/images', ['images' => [$this->png('saved.png')]], ['Accept' => 'application/json'])->assertCreated();
        $snapshot = $this->getJson('/api/admin/products/'.$product->id.'/images')->assertOk()->json('data');

        $this->signInPortal($branchManager);
        $draft = $this->generateDraft();
        $entries = array_map(fn (array $image): array => [
            'product_image_id' => $image['id'],
            'is_primary' => (bool) $image['is_primary'],
            'removed' => false,
        ], $snapshot['images']);
        $entries[] = ['draft_image_id' => $draft['id'], 'is_primary' => false, 'removed' => false];

        $response = $this->post('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'gallery' => json_encode(['base_fingerprint' => $snapshot['fingerprint'], 'revision' => 0, 'entries' => $entries]),
            'scene_draft_id' => $draft['id'],
        ], ['Accept' => 'application/json'])->assertCreated();

        $proposed = $response->json('data.request.proposal.gallery.entries');
        $this->assertSame('marketing_scene', end($proposed)['source']);
        $this->assertFalse(end($proposed)['is_primary']);
        $this->assertSame($snapshot['images'], $this->getJson('/api/store-manager/products/'.$product->id.'/images')->assertOk()->json('data.images'));
    }

    public function test_direct_add_publishes_the_referenced_scene_at_its_place_after_the_card_commits(): void
    {
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $this->signInPortal($this->createAdmin());
        $draft = $this->generateDraft();
        $add = fn (array $fields) => $this->post('/api/admin/product-requests/direct-add', $fields + [
            'store_id' => $warehouse->id,
            'name' => 'Scene chest',
            'details' => 'Walnut',
            'price' => 250,
            'quantity' => 2,
            'scene_draft_id' => $draft['id'],
        ], ['Accept' => 'application/json']);

        $five = array_map(fn (int $index) => $this->png("photo-$index.png"), range(1, 5));
        $add(['images' => $five])->assertUnprocessable()->assertJsonValidationErrors('images');
        $this->assertSame('pending', MarketingSceneDraft::query()->findOrFail($draft['id'])->status);

        $add([
            'images' => [$this->png('front.png'), $this->png('side.png')],
            'scene_index' => 1,
            'primary_index' => 2,
        ])->assertCreated()->assertJsonPath('data.request.decision', 'direct_add');

        $product = Product::query()->where('name', 'Scene chest')->sole();
        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertSame(['uploaded', 'marketing_scene', 'uploaded'], $gallery->pluck('source')->all());
        $this->assertSame([false, false, true], $gallery->pluck('is_primary')->map(fn ($value): bool => (bool) $value)->all());
        $this->assertSame($draft['id'], $gallery->get(1)->source_marketing_scene_draft_id);
        $saved = MarketingSceneDraft::query()->findOrFail($draft['id']);
        $this->assertSame([$product->id, 'approved'], [(int) $saved->product_id, $saved->status]);
        $this->assertNotNull($saved->published_at);
        $this->assertCount(0, Storage::disk('local')->allFiles('scenes/marketing-drafts'));

        $add(['images' => [$this->png('again.png')], 'name' => 'Second chest'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('scene_draft_id');
    }

    public function test_an_online_direct_add_can_make_its_scene_the_primary_photo(): void
    {
        $this->signInPortal($this->createOnlineManager());
        $draft = $this->generateDraft();

        $this->post('/api/online-manager/product-requests/direct-add', [
            'name' => 'Online scene lamp',
            'details' => 'Brass',
            'price' => 60,
            'quantity' => 1,
            'images' => [$this->png('lamp.png')],
            'scene_draft_id' => $draft['id'],
            'primary_index' => 1,
        ], ['Accept' => 'application/json'])->assertCreated();

        $product = Product::query()->where('name', 'Online scene lamp')->sole();
        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertSame(['uploaded', 'marketing_scene'], $gallery->pluck('source')->all());
        $this->assertSame([false, true], $gallery->pluck('is_primary')->map(fn ($value): bool => (bool) $value)->all());
        $this->assertStringEndsWith($gallery->get(1)->image_path, (string) $product->fresh()->image);
    }

    public function test_a_failed_direct_add_scene_publication_keeps_the_card_and_can_be_retried(): void
    {
        $this->signInPortal($this->createOnlineManager());
        $draft = $this->generateDraft();
        $failing = \Mockery::mock(SceneGenerationService::class)->makePartial();
        $failing->shouldReceive('publishMarketingDraftImage')->once()->andThrow(new \RuntimeException('Simulated storage failure.'));
        $this->app->instance(SceneGenerationService::class, $failing);

        $this->post('/api/online-manager/product-requests/direct-add', [
            'name' => 'Pending scene vase',
            'details' => 'Glass',
            'price' => 40,
            'quantity' => 1,
            'images' => [$this->png('vase.png')],
            'scene_draft_id' => $draft['id'],
            'primary_index' => 1,
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.request.scene_publication_pending', true);

        $product = Product::query()->where('name', 'Pending scene vase')->sole();
        $this->assertSame(['uploaded'], ProductImage::query()->where('product_id', $product->id)->pluck('source')->all());
        $this->assertNotNull($product->image);
        $this->assertDatabaseHas('marketing_scene_drafts', ['id' => $draft['id'], 'status' => 'approved', 'product_id' => $product->id, 'published_at' => null]);

        $this->app->forgetInstance(SceneGenerationService::class);
        $this->postJson('/api/staff/scene/marketing/'.$draft['id'].'/save')->assertOk()->assertJsonPath('ok', true);
        $this->assertSame(['uploaded', 'marketing_scene'], ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->pluck('source')->all());
    }

    public function test_a_retried_direct_add_scene_publication_keeps_its_arranged_position(): void
    {
        $this->signInPortal($this->createOnlineManager());
        $draft = $this->generateDraft();
        $failing = \Mockery::mock(SceneGenerationService::class)->makePartial();
        $failing->shouldReceive('publishMarketingDraftImage')->once()->andThrow(new \RuntimeException('Simulated storage failure.'));
        $this->app->instance(SceneGenerationService::class, $failing);

        $this->post('/api/online-manager/product-requests/direct-add', [
            'name' => 'Retried scene tray',
            'details' => 'Copper',
            'price' => 55,
            'quantity' => 1,
            'images' => [$this->png('front.png'), $this->png('side.png')],
            'scene_draft_id' => $draft['id'],
            'scene_index' => 1,
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.request.scene_publication_pending', true);

        $this->app->forgetInstance(SceneGenerationService::class);
        $this->postJson('/api/staff/scene/marketing/'.$draft['id'].'/save')->assertOk()->assertJsonPath('ok', true);

        $product = Product::query()->where('name', 'Retried scene tray')->sole();
        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertSame(['uploaded', 'marketing_scene', 'uploaded'], $gallery->pluck('source')->all());
        $this->assertSame([true, false, false], $gallery->pluck('is_primary')->map(fn ($value): bool => (bool) $value)->all());
    }

    public function test_a_scene_placed_first_does_not_become_primary_without_being_chosen(): void
    {
        $this->signInPortal($this->createOnlineManager());
        $draft = $this->generateDraft();

        $this->post('/api/online-manager/product-requests/direct-add', [
            'name' => 'Scene first bowl',
            'details' => 'Copper',
            'price' => 70,
            'quantity' => 1,
            'images' => [$this->png('bowl.png')],
            'scene_draft_id' => $draft['id'],
            'scene_index' => 0,
        ], ['Accept' => 'application/json'])->assertCreated();

        $product = Product::query()->where('name', 'Scene first bowl')->sole();
        $gallery = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get();
        $this->assertSame(['marketing_scene', 'uploaded'], $gallery->pluck('source')->all());
        $this->assertSame([false, true], $gallery->pluck('is_primary')->map(fn ($value): bool => (bool) $value)->all());
    }

    /** @return array{id:string,image_url:string} */
    private function generateDraft(array $extra = []): array
    {
        return $this->post('/api/staff/scene/marketing', $extra + [
            'theme_id' => 'damascus',
            'image' => $this->png('source.png'),
        ], ['Accept' => 'application/json'])->assertOk()->json();
    }

    private function png(string $name): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, base64_decode(self::PNG_BASE64));
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-scene@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

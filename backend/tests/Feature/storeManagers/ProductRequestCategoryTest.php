<?php

namespace Tests\Feature\storeManagers;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** A branch suggests a category in its product requests; a reviewer keeps, changes or clears it (#326). */
class ProductRequestCategoryTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
    }

    public function test_an_addition_request_carries_an_inactive_suggested_category_without_creating_a_product(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        $paused = Category::query()->create(['name' => 'فوانيس', 'name_en' => 'Lanterns', 'is_active' => false]);

        $this->signInPortal($branchManager);
        $this->post('/api/store-manager/product-requests', $this->additionBody(['category_id' => $paused->id]), ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.request.proposal.category_id', $paused->id)
            ->assertJsonPath('data.request.proposed_category.id', $paused->id)
            ->assertJsonPath('data.request.proposed_category.name', 'فوانيس')
            ->assertJsonPath('data.request.proposed_category.name_en', 'Lanterns')
            ->assertJsonPath('data.request.proposed_category.is_active', false);

        $this->assertDatabaseCount('products', 0);
    }

    public function test_admin_approval_gives_the_new_product_the_suggested_category(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        $lanterns = Category::query()->create(['name' => 'فوانيس']);
        $request = $this->submitAddition($branchManager, ['category_id' => $lanterns->id]);

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        $this->assertSame($lanterns->id, Product::query()->sole()->category_id);
    }

    public function test_admin_changes_the_suggested_category_when_approving(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        $lanterns = Category::query()->create(['name' => 'فوانيس']);
        $mosaic = Category::query()->create(['name' => 'موزاييك']);
        $request = $this->submitAddition($branchManager, ['category_id' => $lanterns->id]);

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve', 'category_id' => $mosaic->id])
            ->assertOk()
            ->assertJsonPath('data.request.proposed_category.id', $mosaic->id);

        $this->assertSame($mosaic->id, Product::query()->sole()->category_id);
    }

    public function test_admin_clears_the_suggested_category_to_uncategorized(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        $lanterns = Category::query()->create(['name' => 'فوانيس']);
        $request = $this->submitAddition($branchManager, ['category_id' => $lanterns->id]);

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve', 'category_id' => null])
            ->assertOk()
            ->assertJsonPath('data.request.proposed_category', null);

        $this->assertNull(Product::query()->sole()->category_id);
    }

    public function test_online_manager_changes_or_clears_the_category_in_a_multipart_review(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        $lanterns = Category::query()->create(['name' => 'فوانيس']);
        $mosaic = Category::query()->create(['name' => 'موزاييك', 'is_active' => false]);
        $changed = $this->submitAddition($branchManager, ['category_id' => $lanterns->id, 'name' => 'Changed lantern']);
        $cleared = $this->submitAddition($branchManager, ['category_id' => $lanterns->id, 'name' => 'Cleared lantern']);

        // The dialog sends multipart when the reviewer edits the gallery; «غير مصنف» travels as ''.
        $this->signInPortal($this->createOnlineManager());
        $this->post('/api/online-manager/product-requests/'.$changed['id'].'/review', ['decision' => 'approve', 'category_id' => (string) $mosaic->id], ['Accept' => 'application/json'])
            ->assertOk();
        $this->post('/api/online-manager/product-requests/'.$cleared['id'].'/review', ['decision' => 'approve', 'category_id' => ''], ['Accept' => 'application/json'])
            ->assertOk();

        $this->assertSame($mosaic->id, Product::query()->where('name', 'Changed lantern')->sole()->category_id);
        $this->assertNull(Product::query()->where('name', 'Cleared lantern')->sole()->category_id);
    }

    public function test_reviewers_cannot_choose_a_category_that_does_not_exist(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        $request = $this->submitAddition($branchManager);

        $this->post('/api/store-manager/product-requests', $this->additionBody(['category_id' => 999]), ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve', 'category_id' => 999])
            ->assertUnprocessable();
        $this->signInPortal($this->createOnlineManager());
        $this->postJson('/api/online-manager/product-requests/'.$request['id'].'/review', ['decision' => 'approve', 'category_id' => 999])
            ->assertUnprocessable();

        $this->assertDatabaseCount('products', 0);
    }

    public function test_an_edit_request_changes_the_category_only_when_approved(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic mirror', categoryName: 'مرايا');
        $current = $product->category;
        $lanterns = Category::query()->create(['name' => 'فوانيس']);

        $this->signInPortal($branchManager);
        $request = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'category_id' => $lanterns->id,
        ])->assertCreated()
            ->assertJsonPath('data.request.proposed_category.id', $lanterns->id)
            ->assertJsonPath('data.request.product.category.id', $current->id)
            ->assertJsonPath('data.request.product.category.name', 'مرايا')
            ->json('data.request');

        $this->assertSame($current->id, $product->fresh()->category_id);

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        $this->assertSame($lanterns->id, $product->fresh()->category_id);
    }

    public function test_an_edit_request_can_suggest_uncategorized_and_the_online_manager_can_override_it(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic mirror', categoryName: 'مرايا');
        $lanterns = Category::query()->create(['name' => 'فوانيس']);

        $this->signInPortal($branchManager);
        $request = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'category_id' => null,
        ])->assertCreated()
            ->assertJsonPath('data.request.proposal.category_id', null)
            ->assertJsonPath('data.request.proposed_category', null)
            ->json('data.request');

        $this->signInPortal($this->createOnlineManager());
        $this->postJson('/api/online-manager/product-requests/'.$request['id'].'/review', ['decision' => 'approve', 'category_id' => $lanterns->id])
            ->assertOk();

        $this->assertSame($lanterns->id, $product->fresh()->category_id);
    }

    public function test_the_edit_request_form_suggests_uncategorized_with_an_empty_multipart_value(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic mirror', categoryName: 'مرايا');
        $current = $product->category_id;

        // The branch edit form posts multipart, where «غير مصنف» is an empty string (#326).
        $this->signInPortal($branchManager);
        $this->post('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'name' => 'Mosaic mirror',
            'details' => 'Walnut and mother of pearl',
            'price' => 95,
            'category_id' => '',
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.request.status', 'pending')
            ->assertJsonPath('data.request.proposal.category_id', null);

        $this->assertSame($current, $product->fresh()->category_id);
    }

    public function test_an_edit_request_without_a_category_keeps_the_product_category(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic mirror', categoryName: 'مرايا');
        $current = $product->category_id;

        $this->signInPortal($branchManager);
        $request = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'name' => 'Renamed mosaic mirror',
        ])->assertCreated()->json('data.request');

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', ['decision' => 'approve'])->assertOk();

        $this->assertSame('Renamed mosaic mirror', $product->fresh()->name);
        $this->assertSame($current, $product->fresh()->category_id);
    }

    public function test_linking_to_an_existing_product_keeps_its_category_and_ignores_the_suggestion(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic mirror', categoryName: 'مرايا');
        $current = $product->category_id;
        $lanterns = Category::query()->create(['name' => 'فوانيس']);
        $request = $this->submitAddition($branchManager, ['category_id' => $lanterns->id]);

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$request['id'].'/review', [
            'decision' => 'link',
            'linked_product_id' => $product->id,
            'category_id' => $lanterns->id,
        ])->assertOk()->assertJsonPath('data.request.status', 'linked');

        $this->assertSame($current, $product->fresh()->category_id);
        $this->assertDatabaseCount('products', 1);
    }

    public function test_a_suggested_category_deleted_before_review_leaves_a_new_product_uncategorized(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore();
        $lanterns = Category::query()->create(['name' => 'فوانيس']);
        $addition = $this->submitAddition($branchManager, ['category_id' => $lanterns->id]);
        $lanterns->delete();

        $this->signInPortal($this->createAdmin());
        $this->getJson('/api/admin/product-requests')->assertOk()
            ->assertJsonPath('data.requests.0.proposed_category', null);
        $this->postJson('/api/admin/product-requests/'.$addition['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.proposal.category_id', null);

        $this->assertNull(Product::query()->where('name', 'Brass lantern')->sole()->category_id);
    }

    public function test_an_edit_request_whose_suggested_category_was_deleted_keeps_the_product_category(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Mosaic mirror', categoryName: 'مرايا');
        $current = $product->category_id;
        $edit = $this->submitEditSuggestingADeletedCategory($branchManager, $product);

        $this->signInPortal($this->createAdmin());
        $approved = $this->postJson('/api/admin/product-requests/'.$edit['id'].'/review', ['decision' => 'approve'])
            ->assertOk()
            ->json('data.request.proposal');

        // The approved request no longer names a category, so it reads as no category change.
        $this->assertArrayNotHasKey('category_id', $approved);
        $this->assertSame($current, $product->fresh()->category_id);
    }

    public function test_the_reviewer_choice_still_applies_to_an_edit_whose_suggested_category_was_deleted(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $chosen = $this->createLegacyProduct($branch, 'Chosen mirror', categoryName: 'مرايا');
        $cleared = $this->createLegacyProduct($branch, 'Cleared mirror', categoryName: 'زجاج');
        $mosaic = Category::query()->create(['name' => 'موزاييك']);
        $chosenEdit = $this->submitEditSuggestingADeletedCategory($branchManager, $chosen);
        $clearedEdit = $this->submitEditSuggestingADeletedCategory($branchManager, $cleared);

        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/product-requests/'.$chosenEdit['id'].'/review', ['decision' => 'approve', 'category_id' => $mosaic->id])
            ->assertOk();
        $this->postJson('/api/admin/product-requests/'.$clearedEdit['id'].'/review', ['decision' => 'approve', 'category_id' => null])
            ->assertOk();

        $this->assertSame($mosaic->id, $chosen->fresh()->category_id);
        $this->assertNull($cleared->fresh()->category_id);
    }

    /** @return array<string, mixed> An edit request whose suggested category someone deleted before the review. */
    private function submitEditSuggestingADeletedCategory(User $branchManager, Product $product): array
    {
        $suggested = Category::query()->create(['name' => 'فوانيس '.$product->id]);
        $this->signInPortal($branchManager);
        $request = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'modification',
            'product_id' => $product->id,
            'category_id' => $suggested->id,
        ])->assertCreated()->json('data.request');
        $suggested->delete();

        return $request;
    }

    /** @param array<string, mixed> $overrides @return array<string, mixed> */
    private function submitAddition(User $branchManager, array $overrides = []): array
    {
        $this->signInPortal($branchManager);

        return $this->post('/api/store-manager/product-requests', $this->additionBody($overrides), ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('data.request');
    }

    /** @param array<string, mixed> $overrides @return array<string, mixed> */
    private function additionBody(array $overrides = []): array
    {
        return array_replace([
            'type' => 'addition',
            'name' => 'Brass lantern',
            'details' => 'Hand-cut Damascus pattern',
            'price' => 200,
            'quantity' => 4,
            'images' => [UploadedFile::fake()->createWithContent('lantern.png', base64_decode(self::PNG_BASE64))],
        ], $overrides);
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

<?php

namespace Tests\Feature\admins;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #420: a product's optional English description. The people who may write its English name write it
 * too (ADR 0038). Nothing translates it: without one, customers get null and the Arabic description.
 */
class ProductEnglishDescriptionTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** An 8x8 PNG; the test environment has no GD. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    private const ENGLISH = 'A round copper tray engraved by hand.';

    /** @return array<string, array{string}> */
    public static function catalogRoles(): array
    {
        return ['the stores manager' => ['admin'], 'the online manager' => ['online-manager']];
    }

    #[DataProvider('catalogRoles')]
    public function test_a_new_card_keeps_its_english_description_and_customers_get_it(string $role): void
    {
        Storage::fake('public');
        $this->signInPortal($role === 'admin' ? $this->createAdmin() : $this->createOnlineManager());
        $store = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        $id = $this->post("/api/{$role}/product-requests/direct-add", [
            ...($role === 'admin' ? ['store_id' => $store->id] : []),
            'quantity' => 2,
            'name' => 'صينية نحاس',
            'details' => 'صينية نحاس محفورة يدوياً.',
            'details_en' => self::ENGLISH,
            'price' => 65,
            'images' => [UploadedFile::fake()->createWithContent('tray.png', base64_decode(self::PNG_BASE64, true))],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request.resolved_product.id');

        $this->getJson("/api/{$role}/products")->assertOk()->assertJsonPath('data.products.0.details_en', self::ENGLISH);
        $this->customerSees($id, self::ENGLISH);

        // More stock of a card is no edit of it.
        $this->postJson("/api/{$role}/product-requests/direct-add", [
            ...($role === 'admin' ? ['store_id' => $store->id] : []), 'product_id' => $id, 'quantity' => 1, 'details_en' => 'Other',
        ])->assertUnprocessable()->assertJsonValidationErrors('details_en');
    }

    #[DataProvider('catalogRoles')]
    public function test_an_edit_changes_removes_or_leaves_the_english_description(string $role): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $this->signInPortal($role === 'admin' ? $this->createAdmin() : $this->createOnlineManager());
        $url = "/api/{$role}/products/{$product->id}";

        $this->putJson($url, ['details_en' => self::ENGLISH])->assertOk()->assertJsonPath('data.product.details_en', self::ENGLISH);
        $this->putJson($url, ['price' => 90])->assertOk()->assertJsonPath('data.product.details_en', self::ENGLISH);
        $this->putJson($url, ['details_en' => str_repeat('a', 10001)])->assertUnprocessable()->assertJsonValidationErrors('details_en');
        $this->putJson($url, ['details_en' => ''])->assertOk()->assertJsonPath('data.product.details_en', null);

        $this->customerSees($product->id, null);
    }

    #[DataProvider('catalogRoles')]
    public function test_whoever_approves_a_new_card_can_write_its_english_description(string $role): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $existing = $this->createProduct($store);
        $this->signInPortal($role === 'admin' ? $this->createAdmin() : $this->createOnlineManager());
        // A branch proposes in Arabic, so an English text in its proposal is dropped.
        $propose = fn (?Product $product = null): ProductRequest => ProductRequest::query()->create([
            'type' => 'addition', 'status' => 'pending', 'requester_id' => $manager->id, 'requester_name' => 'Store Manager',
            'store_id' => $store->id, 'product_id' => $product?->id, 'quantity' => 2,
            'proposal' => ['name' => 'صينية نحاس', 'details' => 'صينية نحاس محفورة يدوياً.', 'details_en' => 'From the branch', 'price' => 65],
        ]);
        $review = fn (ProductRequest $request, array $answer) => $this->postJson("/api/{$role}/product-requests/{$request->id}/review", $answer);

        $id = $review($propose(), ['decision' => 'approve', 'details_en' => self::ENGLISH])->assertOk()->json('data.request.resolved_product.id');
        $this->assertSame(self::ENGLISH, Product::query()->findOrFail($id)->details_en);
        $id = $review($propose(), ['decision' => 'approve'])->assertOk()->json('data.request.resolved_product.id');
        $this->assertNull(Product::query()->findOrFail($id)->details_en);

        $review($propose($existing), ['decision' => 'approve', 'details_en' => self::ENGLISH])->assertUnprocessable()->assertJsonValidationErrors('details_en');
        $review($propose(), ['decision' => 'link', 'linked_product_id' => $existing->id, 'details_en' => self::ENGLISH])
            ->assertUnprocessable()->assertJsonValidationErrors('details_en');
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online@example.com', 'password' => 'password123',
            'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->sole()->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    /** On the product's own page and in the shop's list. */
    private function customerSees(int $productId, ?string $english): void
    {
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/customers/products/details', ['product_id' => $productId])->assertOk()->assertJsonPath('data.product.details_en', $english);
        $catalog = $this->getJson('/api/customers/products')->assertOk()->json('data.products');
        $this->assertSame($english, collect($catalog)->firstWhere('id', $productId)['details_en']);
    }
}

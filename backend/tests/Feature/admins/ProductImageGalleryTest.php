<?php

namespace Tests\Feature\admins;

use App\Models\Product;
use App\Models\ProductImage;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Support\ProductImagePath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductImageGalleryTest extends TestCase
{
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_can_add_the_first_gallery_image_and_it_becomes_primary(): void
    {
        Storage::fake('public');
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        $admin = $this->createAdmin();

        $this->signInPortal($admin);

        $this->post('/api/admin/products/'.$product->id.'/images', [
            'images' => [self::fakePng('front.png')],
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.images.0.is_primary', true)
            ->assertJsonPath('data.images.0.sort_order', 0)
            ->assertJsonPath('data.images.0.source', 'uploaded');

        $image = ProductImage::query()->sole();
        $this->assertSame($product->id, $image->product_id);
        $this->assertSame(ProductImagePath::url($image->image_path), $product->fresh()->image);
        Storage::disk('public')->assertExists($image->image_path);
    }

    public function test_admin_can_reorder_select_a_primary_and_remove_images_safely(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin());

        $this->post('/api/admin/products/'.$product->id.'/images', [
            'images' => [
                self::fakePng('front-one.png'),
                self::fakePng('side.png'),
                self::fakePng('detail.png'),
            ],
        ], ['Accept' => 'application/json'])->assertCreated();

        $ids = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->pluck('id')->all();
        $this->assertCount(3, $ids);

        $this->postJson('/api/admin/products/'.$product->id.'/images/reorder', [
            'order' => [$ids[0], $ids[2], $ids[1]],
        ])->assertOk()
            ->assertJsonPath('data.images.0.id', $ids[0])
            ->assertJsonPath('data.images.1.id', $ids[2])
            ->assertJsonPath('data.images.2.id', $ids[1]);

        $this->postJson('/api/admin/products/'.$product->id.'/images/'.$ids[2].'/primary')
            ->assertOk()
            ->assertJsonPath('data.images.1.id', $ids[2])
            ->assertJsonPath('data.images.1.is_primary', true);
        $this->assertSame(
            ProductImagePath::url(ProductImage::query()->findOrFail($ids[2])->image_path),
            $product->fresh()->image,
        );

        $this->deleteJson('/api/admin/products/'.$product->id.'/images/'.$ids[2], [
            'replacement_image_id' => $ids[2],
        ])->assertUnprocessable();
        $this->assertDatabaseHas('product_images', ['id' => $ids[2]]);

        $this->deleteJson('/api/admin/products/'.$product->id.'/images/'.$ids[2], [
            'replacement_image_id' => $ids[1],
        ])->assertOk()
            ->assertJsonPath('data.images.1.id', $ids[1])
            ->assertJsonPath('data.images.1.is_primary', true);
        $this->assertSame(
            ProductImagePath::url(ProductImage::query()->findOrFail($ids[1])->image_path),
            $product->fresh()->image,
        );

        $this->deleteJson('/api/admin/products/'.$product->id.'/images/'.$ids[0])->assertOk();
        $this->deleteJson('/api/admin/products/'.$product->id.'/images/'.$ids[1])->assertUnprocessable();
        $this->assertDatabaseCount('product_images', 1);
    }

    public function test_staff_order_is_kept_as_arranged_while_customers_see_the_primary_first(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin());

        $this->post('/api/admin/products/'.$product->id.'/images', [
            'images' => [self::fakePng('a.png'), self::fakePng('b.png'), self::fakePng('c.png')],
        ], ['Accept' => 'application/json'])->assertCreated();
        [$a, $b, $c] = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->pluck('id')->all();

        $this->postJson('/api/admin/products/'.$product->id.'/images/reorder', ['order' => [$c, $a, $b]])
            ->assertOk()
            ->assertJsonPath('data.images.0.id', $c)
            ->assertJsonPath('data.images.1.id', $a)
            ->assertJsonPath('data.images.1.is_primary', true)
            ->assertJsonPath('data.images.2.id', $b);

        $this->postJson('/api/admin/products/'.$product->id.'/images/'.$b.'/primary')
            ->assertOk()
            ->assertJsonPath('data.images.0.id', $c)
            ->assertJsonPath('data.images.0.is_primary', false)
            ->assertJsonPath('data.images.1.id', $a)
            ->assertJsonPath('data.images.2.id', $b)
            ->assertJsonPath('data.images.2.is_primary', true)
            ->assertJsonPath('data.images.2.sort_order', 2);
        $this->getJson('/api/admin/products/'.$product->id.'/images')
            ->assertOk()
            ->assertJsonPath('data.images.0.id', $c)
            ->assertJsonPath('data.images.2.id', $b);

        $url = fn (int $id): string => ProductImagePath::url(ProductImage::query()->findOrFail($id)->image_path);
        $this->assertSame($url($b), $product->fresh()->image);
        $this->postJson('/api/customers/products/details', ['id' => $product->id])
            ->assertOk()
            ->assertJsonPath('data.product.images', [$url($b), $url($c), $url($a)]);
    }

    public function test_deleting_the_primary_promotes_the_first_remaining_image_by_staff_order(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin());

        $this->post('/api/admin/products/'.$product->id.'/images', [
            'images' => [self::fakePng('a.png'), self::fakePng('b.png'), self::fakePng('c.png')],
        ], ['Accept' => 'application/json'])->assertCreated();
        [$a, $b, $c] = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->pluck('id')->all();
        $this->postJson('/api/admin/products/'.$product->id.'/images/'.$b.'/primary')->assertOk();

        $this->deleteJson('/api/admin/products/'.$product->id.'/images/'.$b)
            ->assertOk()
            ->assertJsonPath('data.images.0.id', $a)
            ->assertJsonPath('data.images.0.is_primary', true)
            ->assertJsonPath('data.images.1.id', $c)
            ->assertJsonPath('data.images.1.sort_order', 1);
        $this->assertSame(ProductImagePath::url(ProductImage::query()->findOrFail($a)->image_path), $product->fresh()->image);
    }

    public function test_online_manager_can_reorder_set_primary_and_delete_with_its_staff_session(): void
    {
        Storage::fake('public');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createProduct($onlineStore);
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createOnlineManager());
        $base = '/api/online-manager/products/'.$product->id.'/images';

        $this->post($base, ['images' => [self::fakePng('a.png'), self::fakePng('b.png')]], ['Accept' => 'application/json'])
            ->assertCreated();
        [$a, $b] = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->pluck('id')->all();

        $this->postJson($base.'/reorder', ['order' => [$b, $a]])->assertOk()->assertJsonPath('data.images.0.id', $b);
        $this->postJson($base.'/'.$b.'/primary')->assertOk()->assertJsonPath('data.images.0.is_primary', true);
        $this->deleteJson($base.'/'.$b)->assertOk()->assertJsonPath('data.images.0.id', $a)->assertJsonPath('data.images.0.is_primary', true);
        $this->deleteJson($base.'/'.$a)->assertUnprocessable();
        $this->getJson($base)->assertOk()->assertJsonCount(1, 'data.images');
    }

    public function test_uploads_enforce_file_type_size_and_five_image_limit(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin());
        $url = '/api/admin/products/'.$product->id.'/images';

        $this->post($url, ['images' => [UploadedFile::fake()->create('animated.gif', 5, 'image/gif')]], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->post($url, ['images' => [self::fakePng('too-large.png')->size(5121)]], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('product_images', 0);

        $this->post($url, ['images' => array_map(
            fn (int $index) => self::fakePng("image-{$index}.png"),
            range(1, 5),
        )], ['Accept' => 'application/json'])->assertCreated();

        $this->post($url, ['images' => [self::fakePng('sixth.png')]], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('product_images', 5);
    }

    public function test_online_manager_can_manage_online_product_gallery_with_its_staff_session(): void
    {
        Storage::fake('public');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createProduct($onlineStore);
        $product->forceFill(['image' => null])->save();
        $onlineManager = $this->createOnlineManager();

        $this->signInPortal($onlineManager);
        $this->post('/api/online-manager/products/'.$product->id.'/images', [
            'images' => [self::fakePng('online.png')],
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('data.images.0.is_primary', true);
    }

    public function test_admin_product_creation_persists_uploaded_images_in_the_gallery(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $existingProduct = $this->createProduct($store);
        $admin = $this->createAdmin();
        $this->signInPortal($admin);

        $response = $this->post('/api/admin/products', [
            'name' => 'New copper bowl',
            'category_id' => $existingProduct->category_id,
            'price' => 90,
            'quantity' => 4,
            'images' => [
                self::fakePng('bowl-front.png'),
                self::fakePng('bowl-side.png'),
            ],
        ], ['Accept' => 'application/json'])->assertCreated();

        $createdId = $response->json('data.product.id');
        $this->assertCount(2, ProductImage::query()->where('product_id', $createdId)->get());
        $this->assertTrue((bool) ProductImage::query()->where('product_id', $createdId)->where('is_primary', true)->sole());
        $this->assertSame(
            ProductImagePath::url(ProductImage::query()->where('product_id', $createdId)->where('is_primary', true)->value('image_path')),
            Product::query()->findOrFail($createdId)->image,
        );
    }

    public function test_card_update_cannot_replace_the_primary_with_a_text_path(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        $this->signInPortal($this->createAdmin());

        $this->post('/api/admin/products/'.$product->id.'/images', [
            'images' => [self::fakePng('front.png'), self::fakePng('side.png')],
        ], ['Accept' => 'application/json'])->assertCreated();
        $before = ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get(['id', 'image_path', 'is_primary', 'sort_order'])->toArray();
        $mirror = $product->fresh()->image;

        $this->putJson('/api/admin/products/'.$product->id, ['image' => 'legacy-upload/product-front.png'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('image');
        $this->putJson('/api/admin/products/'.$product->id, ['name' => 'Renamed card'])->assertOk();

        $this->assertSame($before, ProductImage::query()->where('product_id', $product->id)->orderBy('sort_order')->get(['id', 'image_path', 'is_primary', 'sort_order'])->toArray());
        $this->assertSame($mirror, $product->fresh()->image);
        $this->assertSame('Renamed card', $product->fresh()->name);
    }

    public function test_card_creation_rejects_a_text_image_path_because_the_gallery_is_the_source(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $existingProduct = $this->createProduct($store);
        $this->signInPortal($this->createAdmin());

        $this->postJson('/api/admin/products', [
            'name' => 'Path-only card',
            'category_id' => $existingProduct->category_id,
            'price' => 40,
            'image' => 'legacy-upload/product-front.png',
        ])->assertUnprocessable()->assertJsonValidationErrors('image');

        $this->assertDatabaseMissing('products', ['name' => 'Path-only card']);
        $this->assertDatabaseCount('product_images', 0);
    }

    public function test_both_delete_routes_reject_branch_staff_and_images_from_another_product(): void
    {
        Storage::fake('public');
        [$branch] = $this->createStoreManagerWithStore();
        $store = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createProduct($store);
        $other = $this->createProduct($store, 'Another mirror');
        $admin = $this->createAdmin();
        $this->signInPortal($admin);
        $upload = fn (Product $card) => $this->post("/api/admin/products/{$card->id}/images", [
            'images' => [self::fakePng('side.png')],
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonCount(2, 'data.images')->json('data.images');
        $images = $upload($product);
        $foreign = $upload($other);

        foreach (['admin' => $admin, 'online-manager' => $this->createOnlineManager()] as $role => $actor) {
            $base = "/api/{$role}/products/{$product->id}/images";
            $this->signInPortal($branch);
            $this->deleteJson($base.'/'.$images[1]['id'])->assertForbidden();
            $this->signInPortal($actor);
            $this->deleteJson($base.'/'.$foreign[1]['id'])->assertNotFound();
            $this->getJson($base)->assertOk()->assertJsonPath('data.images', $images);
            $this->getJson("/api/{$role}/products/{$other->id}/images")->assertOk()->assertJsonPath('data.images', $foreign);
        }
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-gallery@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    private static function fakePng(string $filename): UploadedFile
    {
        return UploadedFile::fake()->createWithContent(
            $filename,
            base64_decode(self::PNG_BASE64, true),
        );
    }
}

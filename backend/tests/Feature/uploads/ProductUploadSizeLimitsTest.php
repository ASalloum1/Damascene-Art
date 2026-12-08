<?php

namespace Tests\Feature\uploads;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #203: every product photo rule refuses a file over 5120 KB with 422. E2E
 * tests cover the largest accepted files through PHP's real limits.
 */
class ProductUploadSizeLimitsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** An 8x8 PNG; the test environment has no GD, so UploadedFile::fake()->image() is unavailable. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    private const JSON_HEADERS = ['Accept' => 'application/json'];

    public function test_admin_product_and_review_photos_over_five_megabytes_get_422(): void
    {
        Storage::fake('public');
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $this->signInPortal($this->createAdmin());

        $this->post('/api/admin/products', ['images' => [$this->png(5121)]], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('images.0');
        $this->put('/api/admin/products/'.$product->id, ['images' => [$this->png(5121)]], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('images.0');
        $this->post('/api/admin/product-requests/1/review', ['decision' => 'approve', 'images' => [$this->png(5121)]], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('images.0');
        $this->post('/api/admin/product-requests/1/review', ['decision' => 'approve', 'image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post('/api/admin/product-requests/direct-add', ['images' => [$this->png(5121)]], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('images.0');

        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_branch_request_photos_over_five_megabytes_get_422(): void
    {
        Storage::fake('public');
        [$manager] = $this->createStoreManagerWithStore();
        $this->signInPortal($manager);

        $this->post('/api/store-manager/product-requests', ['type' => 'addition', 'images' => [$this->png(5121)]], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('images.0');
        $this->post('/api/store-manager/product-requests', ['type' => 'addition', 'image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');

        $this->assertDatabaseCount('product_requests', 0);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_online_manager_gallery_and_review_photos_over_five_megabytes_get_422(): void
    {
        Storage::fake('public');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createProduct($onlineStore);
        $this->signInPortal($this->createOnlineManager());

        $this->post('/api/online-manager/products/'.$product->id.'/images', ['images' => [$this->png(5121)]], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('images.0');
        $this->post('/api/online-manager/product-requests/1/review', ['decision' => 'approve', 'images' => [$this->png(5121)]], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('images.0');
        $this->post('/api/online-manager/product-requests/1/review', ['decision' => 'approve', 'image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');

        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    /** Laravel's post-size check answers product routes with 413 before validation; PHP's real limit is E2E's job. */
    public function test_a_product_upload_body_over_post_max_size_gets_413(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $this->signInPortal($this->createAdmin());

        $this->withServerVariables(['CONTENT_LENGTH' => (string) PHP_INT_MAX])
            ->post('/api/admin/products/'.$product->id.'/images', [], self::JSON_HEADERS)
            ->assertStatus(413);
    }

    private function png(int $kilobytes): UploadedFile
    {
        return UploadedFile::fake()
            ->createWithContent('photo.png', base64_decode(self::PNG_BASE64, true))
            ->size($kilobytes);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-upload-limits@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}

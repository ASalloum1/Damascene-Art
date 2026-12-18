<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\User;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * «حسابي»: a customer uploads, replaces and removes their profile photo (#253). The photo
 * lives on the public disk; a replace or a removal deletes the old file.
 */
class ProfilePhotoTest extends TestCase
{
    use RefreshDatabase;

    private const PHOTO = '/api/customers/profile/photo';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
    }

    private function signedInCustomer(): User
    {
        $user = User::create([
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999000004',
            'email' => 'photo@example.com',
            'password' => 'password123',
            'type' => 'customers',
        ]);
        Customer::create(['user_id' => $user->id]);
        $this->signInPortal($user);

        return $user;
    }

    private function storedPath(?string $url): string
    {
        $this->assertNotNull($url);
        $this->assertStringStartsWith('/storage/profile-photos/', $url);

        return Str::after($url, '/storage/');
    }

    public function test_customer_uploads_a_photo_shown_in_the_profile_and_the_session(): void
    {
        $user = $this->signedInCustomer();
        $photo = UploadedFile::fake()->image('me.png', 400, 400)->size(ProfilePhotoService::MAX_KILOBYTES);

        $url = $this->post(self::PHOTO, ['photo' => $photo])->assertOk()->json('data.profile.profile_photo_url');

        Storage::disk('public')->assertExists($this->storedPath($url));
        $this->assertSame($url, $this->getJson('/api/customers/profile')->assertOk()->json('data.profile.profile_photo_url'));
        $this->assertSame($url, $this->getJson('/api/customers/me')->assertOk()->json('data.user.profile_photo_url'));
        $this->assertSame($url, $this->getJson('/api/customers/account')->assertOk()->json('data.profile.profile_photo_url'));
        $this->assertNotNull($user->fresh()->profile_photo_path);
    }

    public function test_profile_tells_the_form_the_accepted_types_and_size(): void
    {
        $this->signedInCustomer();

        $limits = $this->getJson('/api/customers/profile')->assertOk()->json('data.profile_photo_limits');

        $this->assertSame(ProfilePhotoService::MAX_KILOBYTES * 1024, $limits['max_bytes']);
        $this->assertSame(['image/jpeg', 'image/png', 'image/webp'], $limits['types']);
    }

    public function test_replacing_the_photo_deletes_the_old_file(): void
    {
        $this->signedInCustomer();
        $first = $this->storedPath($this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('one.jpg')])->assertOk()->json('data.profile.profile_photo_url'));

        $second = $this->storedPath($this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('two.webp')])->assertOk()->json('data.profile.profile_photo_url'));

        $this->assertNotSame($first, $second);
        Storage::disk('public')->assertMissing($first);
        Storage::disk('public')->assertExists($second);
    }

    /** The public disk does not throw on a failed write (filesystems.php 'throw' => false). */
    public function test_a_photo_the_disk_cannot_store_fails_and_keeps_the_old_one(): void
    {
        $user = $this->signedInCustomer();
        $first = $this->storedPath($this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('one.jpg')])->assertOk()->json('data.profile.profile_photo_url'));
        $folder = Storage::disk('public')->path('profile-photos');
        chmod($folder, 0555);

        try {
            $response = $this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('two.jpg')]);
        } finally {
            chmod($folder, 0755);
        }

        $response->assertStatus(503);
        $this->assertSame($first, $user->fresh()->profile_photo_path);
        Storage::disk('public')->assertExists($first);
        $this->assertSame([$first], Storage::disk('public')->files('profile-photos'));
    }

    public function test_removing_the_photo_deletes_the_file_and_clears_the_profile(): void
    {
        $user = $this->signedInCustomer();
        $path = $this->storedPath($this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('me.jpg')])->assertOk()->json('data.profile.profile_photo_url'));

        $this->deleteJson(self::PHOTO)->assertOk()->assertJsonPath('data.profile.profile_photo_url', null);

        Storage::disk('public')->assertMissing($path);
        $this->assertNull($user->fresh()->profile_photo_path);
        $this->assertNull($this->getJson('/api/customers/me')->assertOk()->json('data.user.profile_photo_url'));
    }

    public function test_a_file_that_is_not_a_jpeg_png_or_webp_photo_is_refused(): void
    {
        $user = $this->signedInCustomer();

        foreach ([UploadedFile::fake()->create('notes.pdf', 20, 'application/pdf'), UploadedFile::fake()->image('moving.gif')] as $file) {
            $this->post(self::PHOTO, ['photo' => $file], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('photo');
        }

        $this->assertNull($user->fresh()->profile_photo_path);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_a_photo_over_the_size_limit_is_refused(): void
    {
        $user = $this->signedInCustomer();
        $photo = UploadedFile::fake()->image('big.jpg')->size(ProfilePhotoService::MAX_KILOBYTES + 1);

        $this->post(self::PHOTO, ['photo' => $photo], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('photo');

        $this->assertNull($user->fresh()->profile_photo_path);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_a_guest_cannot_change_a_photo(): void
    {
        $this->post(self::PHOTO, ['photo' => UploadedFile::fake()->image('me.png')], ['Accept' => 'application/json'])->assertUnauthorized();
        $this->deleteJson(self::PHOTO)->assertUnauthorized();
    }
}

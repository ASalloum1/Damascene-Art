<?php

namespace Tests\Feature\uploads;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #230: every message photo rule refuses a file over 5120 KB with 422. E2E
 * tests send the largest accepted file through PHP's real limits.
 */
class MessagePhotoSizeLimitsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    /** An 8x8 PNG; the test environment has no GD, so UploadedFile::fake()->image() is unavailable. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    private const JSON_HEADERS = ['Accept' => 'application/json'];

    public function test_staff_support_and_internal_message_photos_over_five_megabytes_get_422(): void
    {
        Storage::fake('local');
        $this->signInPortal($this->createAdmin());

        $this->post('/api/staff/support-conversations', ['image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post('/api/staff/support-conversations/1/messages', ['image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post('/api/staff/internal-conversations/1/messages', ['image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');

        $this->assertDatabaseCount('conversation_messages', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_customer_contact_and_support_photos_over_five_megabytes_get_422(): void
    {
        Storage::fake('local');
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        $this->post('/api/customers/contact-us', ['image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post('/api/customers/support-conversations', ['image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');
        $this->post('/api/customers/support-conversations/1/messages', ['image' => $this->png(5121)], self::JSON_HEADERS)
            ->assertUnprocessable()->assertJsonValidationErrors('image');

        $this->assertDatabaseCount('conversation_messages', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    private function png(int $kilobytes): UploadedFile
    {
        return UploadedFile::fake()
            ->createWithContent('photo.png', base64_decode(self::PNG_BASE64, true))
            ->size($kilobytes);
    }
}

<?php

namespace Tests\Feature\uploads;

use App\Services\shared\ProductImageCleanupService;
use App\Services\shared\SmallProductPhotos;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/** #402: the customer site asks for a product photo in three smaller sizes, and none of these requests is refused. */
class SmallProductPhotosTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
    }

    #[TestWith([96, 96, 72])]
    #[TestWith([480, 480, 360])]
    #[TestWith([960, 800, 600], 'never larger than the photo')]
    public function test_a_copy_is_made_when_it_is_first_asked_for(int $asked, int $width, int $height): void
    {
        Storage::disk('public')->put('product-images/7/photo.jpg', $this->picture('jpeg', 800, 600));

        $answer = $this->get("/storage/product-images/7/photo-{$asked}.webp")->assertOk()->assertHeader('Content-Type', 'image/webp');

        // A public file: whoever keeps it for others keeps nobody's session with it.
        $this->assertSame([], $answer->headers->getCookies());
        // From now on the web server finds it by itself.
        $kept = Storage::disk('public')->get("product-images/7/photo-{$asked}.webp");
        $this->assertSame([$width, $height], array_slice(getimagesizefromstring($kept), 0, 2));
        $this->assertSame($kept, $answer->streamedContent());
    }

    public function test_the_copy_of_a_photo_taken_with_the_phone_turned_stands_upright(): void
    {
        // The tag says that the left side of the scene is the top of the file.
        $exif = "Exif\0\0II*\0".pack('V', 8).pack('v', 1).pack('vvVvv', 0x0112, 3, 1, 6, 0).pack('V', 0);
        $turned = "\xFF\xD8\xFF\xE1".pack('n', strlen($exif) + 2).$exif.substr($this->picture('jpeg', 800, 600), 2);
        Storage::disk('public')->put('product-images/7/turned.jpg', $turned);

        $this->get('/storage/product-images/7/turned-480.webp')->assertOk();

        $this->assertSame([480, 640], array_slice(getimagesizefromstring(Storage::disk('public')->get('product-images/7/turned-480.webp')), 0, 2));
    }

    public function test_what_is_transparent_in_a_photo_stays_transparent(): void
    {
        Storage::disk('public')->put('product-images/7/cut-out.png', $this->picture('png', 800, 600, clear: true));

        $this->get('/storage/product-images/7/cut-out-96.webp')->assertOk();

        $small = imagecreatefromstring(Storage::disk('public')->get('product-images/7/cut-out-96.webp'));
        $this->assertSame(127, imagecolorsforindex($small, imagecolorat($small, 40, 40))['alpha']);
    }

    #[TestWith(['product-images/7/gone-480.webp'], 'no such photo')]
    #[TestWith(['product-images/7/words-480.webp'], 'a file that is no picture')]
    #[TestWith(['product-images/../secret-480.webp'], 'outside the folder of the photos')]
    public function test_nothing_is_made_where_there_is_no_photo(string $path): void
    {
        Storage::disk('public')->put('product-images/7/words.jpg', 'not a picture');
        Storage::disk('public')->put('secret.jpg', $this->picture('jpeg', 800, 600));
        $before = Storage::disk('public')->allFiles();

        $this->get('/storage/'.$path)->assertNotFound();

        $this->assertSame($before, Storage::disk('public')->allFiles());
    }

    public function test_a_copy_cannot_itself_have_copies_that_outlive_the_photo(): void
    {
        $disk = Storage::disk('public');
        $disk->put('product-images/7/photo.jpg', $this->picture('jpeg', 800, 600));
        $this->get('/storage/product-images/7/photo-480.webp')->assertOk();

        $this->get('/storage/product-images/7/photo-480-96.webp')->assertNotFound();
        $disk->assertMissing('product-images/7/photo-480-96.webp');
    }

    public function test_the_copies_go_with_the_photo(): void
    {
        $disk = Storage::disk('public');
        $disk->put('product-images/7/photo.jpg', $this->picture('jpeg', 800, 600));
        $disk->put('product-images/7/other-480.webp', 'the copy of another photo');
        foreach (SmallProductPhotos::of('product-images/7/photo.jpg') as $copy) {
            $this->get('/storage/'.$copy)->assertOk();
        }

        app(ProductImageCleanupService::class)->queuePublicCatalog(['product-images/7/photo.jpg']);
        app(ProductImageCleanupService::class)->drain();

        $this->assertSame(['product-images/7/other-480.webp'], $disk->allFiles());
    }

    private function picture(string $type, int $width, int $height, bool $clear = false): string
    {
        $picture = imagecreatetruecolor($width, $height);
        imagesavealpha($picture, true);
        imagefill($picture, 0, 0, $clear ? 0x7F000000 : 0x8C5A28);
        ob_start();
        $type === 'png' ? imagepng($picture) : imagejpeg($picture);

        return ob_get_clean();
    }
}

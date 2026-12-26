<?php

namespace Tests\Feature\customers;

use App\Services\restorations\DamageMask;
use App\Services\restorations\UprightPhoto;
use App\Support\AiPhoto;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\SendsRestorations;
use Tests\TestCase;

/** #414: what the store keeps of a customer's photo and painted damage, and what it refuses. */
class RestorationPicturesTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    /** Written into the test photos, as phones write the place and the device. */
    private const PLACE = 'Damascus 33.5138N 36.2765E PhoneModel';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        $this->signedInCustomer();
    }

    /**
     * The EXIF standard: the orientation tag names the side of the scene on which the file's row 0 and
     * column 0 are. The seen quarters below follow from it.
     */
    #[TestWith([1, 'red green / blue yellow', 400, 300])]
    #[TestWith([2, 'green red / yellow blue', 400, 300])]
    #[TestWith([3, 'yellow blue / green red', 400, 300])]
    #[TestWith([4, 'blue yellow / red green', 400, 300])]
    #[TestWith([5, 'red blue / green yellow', 300, 400])]
    #[TestWith([6, 'blue red / yellow green', 300, 400])]
    #[TestWith([7, 'yellow green / blue red', 300, 400])]
    #[TestWith([8, 'green yellow / red blue', 300, 400])]
    public function test_a_photo_taken_with_the_phone_turned_is_stored_upright(int $orientation, string $seen, int $width, int $height): void
    {
        $sent = $this->send($this->turnedJpeg($orientation), $this->mask($width, $height))->assertStatus(202)->json('data.restoration');

        $photo = $this->picture($sent['photo_url']);
        $this->assertSame([$width, $height], [imagesx($photo), imagesy($photo)]);
        $this->assertSame([$width, $height], [$sent['width'], $sent['height']]);
        $this->assertSame($seen, $this->seenIn($photo));
    }

    /** The customer paints on the photo as the browser shows it: Chrome turns a PNG by its eXIf chunk, and no WebP. */
    #[TestWith(['png', 'blue red / yellow green', 300, 400])]
    #[TestWith(['webp', 'red green / blue yellow', 400, 300])]
    public function test_the_other_types_are_turned_as_the_browser_turns_them(string $type, string $seen, int $width, int $height): void
    {
        $turned = $type === 'png' ? $this->turnedPng(6) : $this->turnedWebp(6);

        $sent = $this->send($turned, $this->mask($width, $height))->assertStatus(202)->json('data.restoration');

        $this->assertSame($seen, $this->seenIn($this->picture($sent['photo_url'])));
    }

    #[TestWith(['jpeg'])]
    #[TestWith(['png'])]
    #[TestWith(['webp'])]
    public function test_place_and_device_are_not_kept(string $type): void
    {
        $photo = match ($type) {
            'jpeg' => $this->turnedJpeg(1),
            'png' => $this->turnedPng(1),
            'webp' => $this->turnedWebp(1),
        };
        $this->assertStringContainsString(self::PLACE, $photo->getContent());

        $url = $this->send($photo)->assertStatus(202)->json('data.restoration.photo_url');

        $stored = $this->get($url)->assertHeader('Content-Type', 'image/jpeg')->streamedContent();
        $this->assertStringNotContainsString(self::PLACE, $stored);
        $this->assertStringNotContainsString('Exif', $stored);
        foreach (Storage::disk('local')->allFiles() as $file) {
            $this->assertStringNotContainsString(self::PLACE, Storage::disk('local')->get($file));
        }
    }

    #[TestWith([2400, 1800, 1600, 1200])]
    #[TestWith([1801, 2401, 1200, 1600])]
    #[TestWith([1600, 900, 1600, 900])]
    #[TestWith([320, 240, 320, 240])]
    public function test_a_photo_is_made_as_small_as_the_engine_takes_it_and_never_larger(int $width, int $height, int $storedWidth, int $storedHeight): void
    {
        $sent = $this->send($this->photo($width, $height), $this->mask($width, $height))->assertStatus(202)->json('data.restoration');

        $photo = $this->picture($sent['photo_url']);
        $mask = $this->picture($sent['mask_url']);
        $this->assertSame([$storedWidth, $storedHeight], [imagesx($photo), imagesy($photo)]);
        $this->assertSame([$storedWidth, $storedHeight], [imagesx($mask), imagesy($mask)]);
        $this->assertSame([$storedWidth, $storedHeight], [$sent['width'], $sent['height']]);
        $this->assertSame('red green / blue yellow', $this->seenIn($photo));
    }

    /** The engine takes no transparency, and a JPEG has none: without a colour of ours it would turn black. */
    #[TestWith(['png'])]
    #[TestWith(['webp'])]
    public function test_a_transparent_photo_lies_on_white(string $type): void
    {
        $image = imagecreatetruecolor(400, 300);
        imagealphablending($image, false);
        imagesavealpha($image, true);
        imagefill($image, 0, 0, 0x7F000000);

        $url = $this->send($this->file('photo.'.$type, $this->encoded($image, $type)))->assertStatus(202)->json('data.restoration.photo_url');

        $this->assertSame('white white / white white', $this->seenIn($this->picture($url)));
    }

    /** @return array<string, array{callable(self): array<string, UploadedFile>, int, string}> */
    public static function refusedFiles(): array
    {
        return [
            'no photo' => [fn (self $test): array => ['mask' => $test->mask()], 422, 'photo_required'],
            'a GIF' => [fn (self $test): array => ['photo' => $test->photo(400, 300, 'gif'), 'mask' => $test->mask()], 422, 'photo_unsupported'],
            'a text named photo.jpg' => [fn (self $test): array => ['photo' => $test->file('photo.jpg', 'not a photo'), 'mask' => $test->mask()], 422, 'photo_unsupported'],
            'a photo that ends in its header' => [fn (self $test): array => ['photo' => $test->file('photo.png', substr($test->photo(400, 300, 'png')->getContent(), 0, 40)), 'mask' => $test->mask()], 422, 'photo_unsupported'],
            'a photo over its limit in bytes' => [fn (self $test): array => ['photo' => $test->file('photo.jpg', str_pad($test->photo()->getContent(), AiPhoto::MAX_KILOBYTES * 1024 + 1, "\0")), 'mask' => $test->mask()], 413, 'photo_too_large'],
            'a photo over what PHP takes' => [fn (self $test): array => ['photo' => new UploadedFile($test->photo()->getPathname(), 'photo.jpg', 'image/jpeg', UPLOAD_ERR_INI_SIZE, true), 'mask' => $test->mask()], 413, 'photo_too_large'],
            'an upload that broke off' => [fn (self $test): array => ['photo' => new UploadedFile($test->photo()->getPathname(), 'photo.jpg', 'image/jpeg', UPLOAD_ERR_PARTIAL, true), 'mask' => $test->mask()], 422, 'photo_unsupported'],
            'more pixels than the server can open' => [fn (self $test): array => ['photo' => $test->file('photo.png', $test->pngHeader(12000, 9000)), 'mask' => $test->mask()], 422, 'photo_too_many_pixels'],
            'no mask' => [fn (self $test): array => ['photo' => $test->photo()], 422, 'mask_required'],
            'a mask that is no PNG' => [fn (self $test): array => ['photo' => $test->photo(), 'mask' => $test->photo()], 422, 'mask_unreadable'],
            'a mask that ends in its header' => [fn (self $test): array => ['photo' => $test->photo(), 'mask' => $test->file('mask.png', substr($test->mask()->getContent(), 0, 40))], 422, 'mask_unreadable'],
            'a mask with more pixels than the server can open' => [fn (self $test): array => ['photo' => $test->photo(), 'mask' => $test->file('mask.png', $test->pngHeader(12000, 9000))], 422, 'mask_unreadable'],
            'a mask of another shape' => [fn (self $test): array => ['photo' => $test->photo(), 'mask' => $test->mask(300, 400)], 422, 'mask_size_mismatch'],
            'nothing painted' => [fn (self $test): array => ['photo' => $test->photo(), 'mask' => $test->mask(share: 0)], 422, 'mask_empty'],
            'more of the picture painted than the engine takes' => [fn (self $test): array => ['photo' => $test->photo(), 'mask' => $test->mask(share: DamageMask::MAX_SHARE_OF_PICTURE + 0.02)], 422, 'mask_covers_too_much'],
        ];
    }

    #[DataProvider('refusedFiles')]
    public function test_a_file_that_cannot_be_used_is_refused_before_the_engine_with_the_reason(callable $files, int $status, string $code): void
    {
        foreach (['ar', 'en'] as $language) {
            $this->withHeader('Accept-Language', $language);
            $sentence = trans('restorations.'.$code, ['max' => self::maxMegabytes(), 'megapixels' => intdiv(UprightPhoto::MAX_PIXELS, 1_000_000), 'percent' => (int) round(100 * DamageMask::MAX_SHARE_OF_PICTURE)], $language);

            $this->postRestoration($files($this))->assertStatus($status)
                ->assertExactJson(['error_code' => $code, 'message' => $sentence]);

            $this->assertNotSame('restorations.'.$code, $sentence);
            $this->assertDoesNotMatchRegularExpression('/[٠-٩]|:[a-z]/u', $sentence);
        }
        $this->assertDatabaseCount('restorations', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    /** PHP drops the whole request then, so the controller sees no file at all. */
    public function test_a_request_over_what_php_takes_gets_the_same_answer_as_a_large_photo(): void
    {
        $answer = $this->withHeader('Accept-Language', 'en')->withServerVariables(['CONTENT_LENGTH' => (string) PHP_INT_MAX])->postRestoration([]);

        $answer->assertStatus(413)->assertExactJson(['error_code' => 'photo_too_large', 'message' => 'The photo is larger than '.self::maxMegabytes().' MB. Choose a smaller one.']);
    }

    public function test_damage_of_just_under_the_limit_is_taken(): void
    {
        $this->send(mask: $this->mask(share: DamageMask::MAX_SHARE_OF_PICTURE - 0.01))->assertStatus(202);
    }

    /** A phone cannot make a canvas of 48 megapixels, so the page may paint on a smaller one. */
    #[TestWith([200, 150, 202])]
    #[TestWith([800, 600, 202])]
    #[TestWith([133, 100, 202])]
    #[TestWith([200, 151, 202])]
    #[TestWith([200, 153, 422])]
    #[TestWith([206, 150, 422])]
    public function test_a_mask_of_another_size_fits_when_it_has_the_photos_shape(int $width, int $height, int $status): void
    {
        $sent = $this->send(mask: $this->mask($width, $height))->assertStatus($status);

        if ($status === 202) {
            $mask = $this->picture($sent->json('data.restoration.mask_url'));
            $this->assertSame([400, 300], [imagesx($mask), imagesy($mask)]);
            $this->assertSame('white', $this->colourAt($mask, 200, 150));
        }
    }

    /** Both ways of painting work: white on black, and a light colour on nothing. */
    public function test_damage_is_what_is_both_visible_and_light(): void
    {
        $image = imagecreatetruecolor(400, 300);
        imagealphablending($image, false);
        imagesavealpha($image, true);
        imagefill($image, 0, 0, 0x7FFFFFFF); // white, but not visible
        imagefilledrectangle($image, 0, 0, 99, 99, 0x00FFFFFF);
        imagefilledrectangle($image, 100, 0, 199, 99, 0x40FFF0C0); // half visible, light
        imagefilledrectangle($image, 200, 0, 299, 99, 0x00303030); // visible, dark
        imagefilledrectangle($image, 300, 0, 399, 99, 0x78FFFFFF); // hardly visible

        $url = $this->send(mask: $this->file('mask.png', $this->encoded($image, 'png')))->assertStatus(202)->json('data.restoration.mask_url');

        $mask = $this->picture($url);
        $seen = array_map(fn (array $at): string => $this->colourAt($mask, ...$at), [[50, 50], [150, 50], [250, 50], [350, 50], [200, 200]]);
        $this->assertSame(['white', 'white', 'black', 'black', 'black'], $seen);
        // Laid over the photo, it shows the damage alone.
        $this->assertSame(127, imagecolorsforindex($mask, imagecolorat($mask, 200, 200))['alpha']);
        $this->assertSame(0, imagecolorsforindex($mask, imagecolorat($mask, 50, 50))['alpha']);
    }

    private static function maxMegabytes(): int
    {
        return intdiv(AiPhoto::MAX_KILOBYTES, 1024);
    }

    private function turnedJpeg(int $orientation): UploadedFile
    {
        $exif = "Exif\0\0".$this->exif($orientation);

        return $this->file('photo.jpg', "\xFF\xD8\xFF\xE1".pack('n', strlen($exif) + 2).$exif.substr($this->photo()->getContent(), 2));
    }

    private function turnedPng(int $orientation): UploadedFile
    {
        $png = $this->photo(400, 300, 'png')->getContent();
        $afterHeader = 8 + 25;

        return $this->file('photo.png', substr($png, 0, $afterHeader).$this->pngChunk('eXIf', $this->exif($orientation)).substr($png, $afterHeader));
    }

    private function turnedWebp(int $orientation): UploadedFile
    {
        $chunk = fn (string $name, string $data): string => $name.pack('V', strlen($data)).$data.(strlen($data) % 2 ? "\0" : '');
        $size = fn (int $side): string => substr(pack('V', $side - 1), 0, 3);
        $chunks = $chunk('VP8X', "\x08\0\0\0".$size(400).$size(300)).substr($this->photo(400, 300, 'webp')->getContent(), 12).$chunk('EXIF', $this->exif($orientation));

        return $this->file('photo.webp', 'RIFF'.pack('V', strlen($chunks) + 4).'WEBP'.$chunks);
    }

    /** A TIFF block with two entries: a description (0x010E) and the orientation (0x0112). */
    private function exif(int $orientation): string
    {
        $text = self::PLACE."\0";

        return "II*\0".pack('V', 8).pack('v', 2)
            .pack('vvVV', 0x010E, 2, strlen($text), 38)
            .pack('vvVvv', 0x0112, 3, 1, $orientation, 0)
            .pack('V', 0).$text;
    }

    private function pngHeader(int $width, int $height): string
    {
        return "\x89PNG\r\n\x1A\n".$this->pngChunk('IHDR', pack('NNCCCCC', $width, $height, 8, 2, 0, 0, 0)).$this->pngChunk('IEND', '');
    }

    private function pngChunk(string $name, string $data): string
    {
        return pack('N', strlen($data)).$name.$data.pack('N', crc32($name.$data));
    }
}

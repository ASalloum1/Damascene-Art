<?php

namespace Tests\Feature\Email;

use App\Support\EmailPicture;
use GdImage;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** How a product photo looks once it is small enough for an email (#381). */
class EmailPictureTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
    }

    public function test_a_photo_taken_with_a_turned_phone_stands_upright(): void
    {
        // Red on the left and blue on the right, with the note "turn a quarter to the right".
        $photo = imagecreatetruecolor(200, 100);
        imagefilledrectangle($photo, 0, 0, 99, 99, 0xFF0000);
        imagefilledrectangle($photo, 100, 0, 199, 99, 0x0000FF);
        ob_start();
        imagejpeg($photo, null, 95);
        $exif = "Exif\0\0MM\0\x2A\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0";
        $jpeg = substr_replace(ob_get_clean(), "\xFF\xE1".pack('n', strlen($exif) + 2).$exif, 2, 0);
        Storage::disk('public')->put('turned.jpg', $jpeg);

        $picture = imagecreatefromstring(EmailPicture::jpeg('turned.jpg'));

        $this->assertColor(0xFF0000, $picture, 240, 60);
        $this->assertColor(0x0000FF, $picture, 240, 420);
    }

    public function test_a_transparent_photo_stands_on_white(): void
    {
        $photo = imagecreatetruecolor(300, 300);
        imagesavealpha($photo, true);
        imagefill($photo, 0, 0, imagecolorallocatealpha($photo, 0, 0, 0, 127));
        ob_start();
        imagepng($photo);
        Storage::disk('public')->put('clear.png', ob_get_clean());

        $this->assertColor(0xFFFFFF, imagecreatefromstring(EmailPicture::jpeg('clear.png')), 240, 240);
    }

    private function assertColor(int $expected, GdImage $picture, int $x, int $y): void
    {
        $seen = imagecolorat($picture, $x, $y);
        foreach ([16, 8, 0] as $channel) {
            $this->assertEqualsWithDelta(($expected >> $channel) & 0xFF, ($seen >> $channel) & 0xFF, 12);
        }
    }
}

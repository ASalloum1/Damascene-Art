<?php

namespace Tests\Unit;

use App\Services\restorations\MarkedPhoto;
use GdImage;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

/** #415: the picture that shows the store where the customer painted the damage. */
class MarkedPhotoTest extends TestCase
{
    /** The largest picture that is stored, and a small one, in the light and in the dark. */
    #[TestWith([1600, 1200, 0x40])]
    #[TestWith([1600, 1200, 0xC0])]
    #[TestWith([1200, 1600, 0x80])]
    #[TestWith([400, 300, 0x80])]
    public function test_a_line_runs_around_the_damage_and_the_damage_stays_visible(int $width, int $height, int $grey): void
    {
        $photo = imagecreatetruecolor($width, $height);
        imagefill($photo, 0, 0, $grey << 16 | $grey << 8 | $grey);
        // A palette picture like DamageMask makes: a square in the middle, half as long as the shorter side.
        $mask = imagecreate($width, $height);
        imagecolortransparent($mask, imagecolorallocate($mask, 0, 0, 0));
        $white = imagecolorallocate($mask, 255, 255, 255);
        $side = intdiv(min($width, $height), 2);
        [$left, $top] = [intdiv($width - $side, 2), intdiv($height - $side, 2)];
        imagefilledrectangle($mask, $left, $top, $left + $side, $top + $side, $white);

        $marked = imagecreatefromstring(MarkedPhoto::draw($this->bytes($photo, 'jpeg'), $this->bytes($mask, 'png')));

        $this->assertSame([$width, $height], [imagesx($marked), imagesy($marked)]);
        // Along the middle row, from the left: the photo as it was, a light edge, the red line, and the damage under a thin red.
        $line = max(2, (int) round(max($width, $height) * 0.006));
        $this->assertSame('photo', $this->seen($marked, $left - 40, $grey));
        $this->assertSame('edge', $this->seen($marked, $left - $line - 1, $grey));
        $this->assertSame('line', $this->seen($marked, $left - intdiv($line, 2) - 1, $grey));
        $this->assertSame('tinted photo', $this->seen($marked, intdiv($width, 2), $grey));
    }

    private function seen(GdImage $image, int $x, int $grey): string
    {
        $rgb = imagecolorat($image, $x, intdiv(imagesy($image), 2));
        [$red, $green, $blue] = [$rgb >> 16 & 0xFF, $rgb >> 8 & 0xFF, $rgb & 0xFF];

        return match (true) {
            $red > 180 && max($green, $blue) < 90 => 'line',
            // A JPEG is off by a little.
            max(abs($red - $grey), abs($green - $grey), abs($blue - $grey)) <= 6 => 'photo',
            min($green, $blue) > min(250, $grey + 40) => 'edge',
            $red > $green + 10 && abs($green - $grey) < 60 => 'tinted photo',
            default => "{$red} {$green} {$blue}",
        };
    }

    private function bytes(GdImage $image, string $type): string
    {
        ob_start();
        $type === 'jpeg' ? imagejpeg($image, null, 95) : imagepng($image);

        return ob_get_clean();
    }
}

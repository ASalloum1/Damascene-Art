<?php

namespace App\Services\restorations;

use GdImage;

/** The customer's photo with a line around the damage they painted, so that the store sees at once where it is. */
class MarkedPhoto
{
    /** The line, and a light edge around it that keeps it visible on dark and on red wood. */
    private const LINE = [0xE0, 0x1E, 0x1E];

    private const EDGE = [0xFF, 0xFF, 0xFF];

    /** Shares of the picture's longest side. */
    private const LINE_WIDTH = 0.006;

    private const EDGE_WIDTH = 0.003;

    /** Over the damage itself, which stays easy to see: GD counts from 0 (opaque) to 127 (invisible). */
    private const TINT_TRANSPARENCY = 104;

    /** A stamp at this many points of a circle around the damage draws a round line. */
    private const STAMPS = 16;

    /**
     * GD's own copies do the work: looking at every pixel from PHP takes a second.
     *
     * @param  string  $jpeg  the stored photo
     * @param  string  $mask  its DamageMask: a palette PNG of the same size, transparent where nothing is painted
     * @return string a JPEG
     */
    public static function draw(string $jpeg, string $mask): string
    {
        $photo = imagecreatefromstring($jpeg);
        $damage = imagecreatefromstring($mask);
        [$width, $height] = [imagesx($photo), imagesy($photo)];
        $line = max(2, (int) round(max($width, $height) * self::LINE_WIDTH));
        $edge = max(1, (int) round(max($width, $height) * self::EDGE_WIDTH));

        $marks = imagecreatetruecolor($width, $height);
        imagealphablending($marks, false);
        imagefill($marks, 0, 0, imagecolorallocatealpha($marks, 0, 0, 0, 127));
        self::stamp($marks, $damage, self::EDGE, $line + $edge);
        self::stamp($marks, $damage, self::LINE, $line);
        self::stamp($marks, $damage, self::LINE, 0, self::TINT_TRANSPARENCY);
        imagecopy($photo, $marks, 0, 0, 0, 0, $width, $height);

        ob_start();
        imagejpeg($photo, null, UprightPhoto::JPEG_QUALITY);

        return ob_get_clean();
    }

    /** @param  array{int, int, int}  $colour */
    private static function stamp(GdImage $marks, GdImage $damage, array $colour, int $distance, int $transparency = 0): void
    {
        // Every colour of the mask that is not its transparent one is painted damage.
        for ($index = 0; $index < imagecolorstotal($damage); $index++) {
            if ($index !== imagecolortransparent($damage)) {
                imagecolorset($damage, $index, ...$colour, alpha: $transparency);
            }
        }
        for ($stamp = 0; $stamp < ($distance === 0 ? 1 : self::STAMPS); $stamp++) {
            $angle = 2 * M_PI * $stamp / self::STAMPS;
            imagecopy($marks, $damage, (int) round($distance * cos($angle)), (int) round($distance * sin($angle)), 0, 0, imagesx($damage), imagesy($damage));
        }
    }
}

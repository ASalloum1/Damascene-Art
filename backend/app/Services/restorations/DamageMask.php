<?php

namespace App\Services\restorations;

use App\Exceptions\RestorationRefused;
use GdImage;
use Illuminate\Http\UploadedFile;

/**
 * The damage that a customer painted on their upright photo, as the engine takes it: a PNG of exactly
 * the stored photo's size, white on the damage. The rest is black and transparent, so that a page can
 * lay the same file over the photo.
 */
final readonly class DamageMask
{
    /**
     * The largest painted share of the whole PICTURE that becomes a restoration; RestorationService refuses more
     * before the engine. The store takes any share (RestorationRequestService). The share of the box's LID is
     * another number, which only the engine knows (`damage_share`), with a limit of its own there and the page's
     * warning in config/services.php (`mosaic.large_damage_share`).
     */
    public const MAX_SHARE_OF_PICTURE = 0.40;

    /** A painted pixel is at least this visible (0..1) and this light (0..255). */
    private const VISIBLE_FROM = 0.25;

    private const LIGHT_FROM = 128;

    /** @param  float  $share  the painted share of the picture, above 0 and up to 1 */
    private function __construct(public string $png, public float $share) {}

    /** @param  mixed  $file  the request's `mask`, painted on the photo at any size */
    public static function fromUpload(mixed $file, UprightPhoto $photo): self
    {
        if (! $file instanceof UploadedFile) {
            throw new RestorationRefused('mask_required', 422);
        }
        $header = $file->isValid() ? @getimagesize($file->getPathname()) : false;
        if (! $header || $header[2] !== IMAGETYPE_PNG || $header[0] * $header[1] > UprightPhoto::MAX_PIXELS) {
            throw new RestorationRefused('mask_unreadable', 422);
        }
        if (! self::hasShapeOf($photo, $header[0], $header[1])) {
            throw new RestorationRefused('mask_size_mismatch', 422);
        }
        LargePictureMemory::allow();
        $painted = @imagecreatefrompng($file->getPathname()) ?: throw new RestorationRefused('mask_unreadable', 422);

        return self::fromPainting($painted, $photo->width, $photo->height);
    }

    /** A canvas has whole pixels, so one side may be a pixel off. */
    private static function hasShapeOf(UprightPhoto $photo, int $width, int $height): bool
    {
        return abs($width * $photo->takenHeight / $photo->takenWidth - $height) <= 1
            || abs($height * $photo->takenWidth / $photo->takenHeight - $width) <= 1;
    }

    private static function fromPainting(GdImage $painted, int $width, int $height): self
    {
        $fitted = imagecreatetruecolor($width, $height);
        imagealphablending($fitted, false);
        imagecopyresampled($fitted, $painted, 0, 0, 0, 0, $width, $height, imagesx($painted), imagesy($painted));

        $mask = imagecreate($width, $height);
        imagecolortransparent($mask, imagecolorallocate($mask, 0, 0, 0));
        $white = imagecolorallocate($mask, 255, 255, 255);
        $damaged = 0;
        // GD counts transparency from 0 (opaque) to 127.
        $faintest = (int) (127 * (1 - self::VISIBLE_FROM));
        for ($y = 0; $y < $height; $y++) {
            for ($x = 0; $x < $width; $x++) {
                $pixel = imagecolorat($fitted, $x, $y);
                if ($pixel >> 24 <= $faintest
                    && (299 * ($pixel >> 16 & 0xFF) + 587 * ($pixel >> 8 & 0xFF) + 114 * ($pixel & 0xFF)) >= 1000 * self::LIGHT_FROM) {
                    imagesetpixel($mask, $x, $y, $white);
                    $damaged++;
                }
            }
        }
        if ($damaged === 0) {
            throw new RestorationRefused('mask_empty', 422);
        }
        ob_start();
        imagepng($mask);

        return new self(ob_get_clean(), $damaged / ($width * $height));
    }
}

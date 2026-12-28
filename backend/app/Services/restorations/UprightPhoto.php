<?php

namespace App\Services\restorations;

use App\Exceptions\RestorationRefused;
use App\Support\AiPhoto;
use GdImage;
use Illuminate\Http\UploadedFile;

/**
 * A customer's photo of a box as the store keeps it and the engine takes it: upright, no larger than
 * the engine's size, opaque, and without what the phone wrote into the file (place, time, device).
 */
final readonly class UprightPhoto
{
    /** The longest side the engine takes, in pixels: MOSAIC_MAX_IMAGE_SIDE of ai-services/mosaic-restore (ADR 0059). */
    public const MAX_SIDE = 1600;

    /** As getimagesize() names them. */
    public const TYPES = [IMAGETYPE_JPEG => 'image/jpeg', IMAGETYPE_PNG => 'image/png', IMAGETYPE_WEBP => 'image/webp'];

    /**
     * A phone's photo has up to 64 megapixels at the sizes that stay under 10 MB. An open picture takes
     * 4 bytes a pixel, and a progressive JPEG more, so a small file with huge sides is refused by its header.
     */
    public const MAX_PIXELS = 65_000_000;

    /**
     * @param  int  $takenWidth  the customer's own photo, upright, before it was made smaller
     */
    private function __construct(
        public string $jpeg,
        public int $width,
        public int $height,
        public int $takenWidth,
        public int $takenHeight,
    ) {}

    /** @param  mixed  $file  the request's `photo` */
    public static function fromUpload(mixed $file): self
    {
        if (! $file instanceof UploadedFile) {
            throw new RestorationRefused('photo_required', 422);
        }
        // PHP itself drops a file over its upload_max_filesize, and keeps nothing of an upload that broke off.
        $arrived = $file->isValid();
        if (in_array($file->getError(), [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $arrived && $file->getSize() > AiPhoto::MAX_KILOBYTES * 1024) {
            throw self::tooLarge();
        }
        // The file's own first bytes decide the type, not its name or what the browser says.
        $header = $arrived ? @getimagesize($file->getPathname()) : false;
        if (! $header || ! isset(self::TYPES[$header[2]])) {
            throw new RestorationRefused('photo_unsupported', 422);
        }
        if ($header[0] * $header[1] > self::MAX_PIXELS) {
            throw new RestorationRefused('photo_too_many_pixels', 422, ['megapixels' => intdiv(self::MAX_PIXELS, 1_000_000)]);
        }
        LargePictureMemory::allow();
        $photo = self::open($file->getPathname(), $header[2]) ?: throw new RestorationRefused('photo_unsupported', 422);
        $orientation = self::orientation($file->getPathname(), $header[2]);
        // Smaller first, so that only the small picture is turned.
        $upright = self::turned(self::fitted($photo), $orientation);
        [$width, $height] = $orientation >= 5 ? [$header[1], $header[0]] : [$header[0], $header[1]];

        return new self(self::jpeg($upright), imagesx($upright), imagesy($upright), $width, $height);
    }

    /** Also the answer to a photo so large that PHP drops the whole request (bootstrap/app.php). */
    public static function tooLarge(): RestorationRefused
    {
        return new RestorationRefused('photo_too_large', 413, ['max' => intdiv(AiPhoto::MAX_KILOBYTES, 1024)]);
    }

    /** @param  int  $type  one of TYPES */
    public static function open(string $path, int $type): GdImage|false
    {
        return match ($type) {
            IMAGETYPE_JPEG => @imagecreatefromjpeg($path),
            IMAGETYPE_PNG => @imagecreatefrompng($path),
            IMAGETYPE_WEBP => @imagecreatefromwebp($path),
        };
    }

    /** On white, within the engine's size, never enlarged. */
    private static function fitted(GdImage $photo): GdImage
    {
        [$width, $height] = [imagesx($photo), imagesy($photo)];
        $scale = min(1, self::MAX_SIDE / max($width, $height));
        $fittedWidth = max(1, (int) round($width * $scale));
        $fittedHeight = max(1, (int) round($height * $scale));
        $fitted = imagecreatetruecolor($fittedWidth, $fittedHeight);
        imagefill($fitted, 0, 0, 0xFFFFFF);
        imagecopyresampled($fitted, $photo, 0, 0, 0, 0, $fittedWidth, $fittedHeight, $width, $height);

        return $fitted;
    }

    /**
     * How the browser turns the photo before the customer paints on it. Chrome turned a JPEG and a PNG by their
     * EXIF orientation and left a WebP as it was (tried headless on 2026-12-26).
     *
     * @return int 1 to 8, as EXIF numbers them; 1 is upright
     */
    public static function orientation(string $path, int $type): int
    {
        $exif = match ($type) {
            IMAGETYPE_JPEG => @exif_read_data($path),
            IMAGETYPE_PNG => self::exifOfPng($path),
            IMAGETYPE_WEBP => false,
        };
        $orientation = $exif['Orientation'] ?? 1;

        return is_int($orientation) && $orientation >= 1 && $orientation <= 8 ? $orientation : 1;
    }

    /** exif_read_data() reads JPEG and TIFF. A PNG carries a whole TIFF block in its eXIf chunk. */
    private static function exifOfPng(string $path): array|false
    {
        $png = fopen($path, 'rb');
        try {
            fseek($png, 8);
            while (strlen($head = (string) fread($png, 8)) === 8) {
                ['size' => $size, 'name' => $name] = unpack('Nsize/a4name', $head);
                if ($name === 'eXIf' && $size > 0) {
                    $block = fopen('php://memory', 'w+b');
                    fwrite($block, (string) fread($png, min($size, 65536)));
                    rewind($block);

                    return @exif_read_data($block);
                }
                fseek($png, $size + 4, SEEK_CUR);
            }

            return false;
        } finally {
            fclose($png);
        }
    }

    /** imagerotate() turns counter-clockwise. */
    public static function turned(GdImage $photo, int $orientation): GdImage
    {
        $degrees = [3 => 180, 5 => 270, 6 => 270, 7 => 90, 8 => 90][$orientation] ?? 0;
        $turned = $degrees === 0 ? $photo : imagerotate($photo, $degrees, 0);
        if (in_array($orientation, [2, 5, 7], true)) {
            imageflip($turned, IMG_FLIP_HORIZONTAL);
        } elseif ($orientation === 4) {
            imageflip($turned, IMG_FLIP_VERTICAL);
        }

        return $turned;
    }

    /** Every picture the store keeps of a box, in one quality: the photo and the proposal look the same beside each other. */
    public static function jpeg(GdImage $picture): string
    {
        ob_start();
        imagejpeg($picture, null, 92);

        return ob_get_clean();
    }
}

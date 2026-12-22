<?php

namespace App\Support;

use GdImage;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * A product photo made ready for an email: a small square JPEG, because many email programs
 * cannot open WebP. Call it when the email is sent, never in the customer's request.
 */
final class EmailPicture
{
    /** Twice the widest place a design shows it at, for sharp screens. */
    private const EDGE = 480;

    /** GD needs about 5 bytes per pixel; a larger photo could end the worker, which nothing can catch. */
    private const MAX_PIXELS = 50_000_000;

    /** @return string|null the JPEG, or null when the photo is missing or cannot be read */
    public static function jpeg(?string $image): ?string
    {
        if ($image === null || trim($image) === '') {
            return null;
        }

        try {
            $bytes = Storage::disk('public')->get(ProductImagePath::resolveStoragePath($image));
            $size = $bytes === null ? false : @getimagesizefromstring($bytes);
            if ($size === false || $size[0] * $size[1] > self::MAX_PIXELS) {
                return null;
            }
            $photo = @imagecreatefromstring($bytes);

            return $photo === false ? null : self::encode(self::square(self::upright($photo, $bytes)));
        } catch (Throwable $exception) {
            Log::warning('EmailPicture::jpeg: a product photo could not be prepared for an email.', [
                'exception' => $exception::class,
            ]);

            return null;
        }
    }

    /** The middle of the photo, on white where it is transparent. */
    private static function square(GdImage $photo): GdImage
    {
        [$width, $height] = [imagesx($photo), imagesy($photo)];
        $side = min($width, $height);
        $square = imagecreatetruecolor(self::EDGE, self::EDGE);
        imagefill($square, 0, 0, imagecolorallocate($square, 255, 255, 255));
        imagecopyresampled(
            $square, $photo, 0, 0,
            intdiv($width - $side, 2), intdiv($height - $side, 2),
            self::EDGE, self::EDGE, $side, $side,
        );

        return $square;
    }

    /** Phones save a turned photo with a note of its direction, which GD does not read. */
    private static function upright(GdImage $photo, string $bytes): GdImage
    {
        if (! str_starts_with($bytes, "\xFF\xD8") || ! function_exists('exif_read_data')) {
            return $photo;
        }
        $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode($bytes));
        $angle = [3 => 180, 6 => 270, 8 => 90][$exif['Orientation'] ?? 1] ?? 0;

        return $angle === 0 ? $photo : imagerotate($photo, $angle, 0);
    }

    private static function encode(GdImage $picture): string
    {
        ob_start();
        try {
            imagejpeg($picture, null, 80);
        } finally {
            $jpeg = ob_get_clean();
        }

        return $jpeg;
    }
}

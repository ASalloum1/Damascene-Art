<?php

namespace App\Services\shared;

use App\Services\restorations\LargePictureMemory;
use App\Services\restorations\UprightPhoto;
use GdImage;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

/**
 * The smaller copies of a product photo that the customer site asks for (frontend/customer-guest/src/lib/picture.ts):
 * `0.jpg` has `0-96.webp`, `0-480.webp` and `0-960.webp` beside it. A copy is made when somebody asks for it the first
 * time, whatever put the photo there. After that the web server finds the file by itself.
 */
final class SmallProductPhotos
{
    /** The folder of the photos on the public disk. */
    public const FOLDER = 'product-images/';

    /** What names a copy in that folder. */
    public const COPY = '.+-(?:96|480|960)\.webp';

    private const WIDTHS = [96, 480, 960];

    private const EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

    /** @return list<string> where the copies of this photo stand, made or not */
    public static function of(string $photo): array
    {
        $name = preg_replace('/\.\w+$/', '', $photo);

        return array_map(fn (int $width): string => "{$name}-{$width}.webp", self::WIDTHS);
    }

    /**
     * Makes the copy with this name and gives its file, or null when there is no photo that it could be a copy of.
     *
     * @param  string  $name  in FOLDER, and like COPY
     */
    public function make(string $name): ?string
    {
        if (str_contains($name, '..') || ! preg_match('/^(.+)-(\d+)\.webp$/', $name, $parts)) {
            return null;
        }
        $disk = Storage::disk('public');
        foreach (self::EXTENSIONS as $extension) {
            $photo = self::FOLDER.$parts[1].'.'.$extension;
            if (preg_match('/^'.self::COPY.'$/', $photo) || ! $disk->exists($photo)) {
                continue;
            }
            $copy = $this->copyOf($disk->path($photo), (int) $parts[2]);
            if ($copy === null) {
                return null;
            }
            $file = $disk->path(self::FOLDER.$name);
            // Whole or not at all: another visitor can ask for the same copy at this moment.
            File::replace($file, $copy);

            return $file;
        }

        return null;
    }

    private function copyOf(string $file, int $width): ?string
    {
        $header = @getimagesize($file);
        if (! $header || ! isset(UprightPhoto::TYPES[$header[2]]) || $header[0] * $header[1] > UprightPhoto::MAX_PIXELS) {
            return null;
        }
        LargePictureMemory::allow();
        $photo = UprightPhoto::open($file, $header[2]);
        if (! $photo) {
            return null;
        }
        $orientation = UprightPhoto::orientation($file, $header[2]);
        // Smaller first, so that only the small picture is turned. A photo on its side is as wide as it was high.
        $scale = min(1, $width / ($orientation >= 5 ? $header[1] : $header[0]));
        $small = UprightPhoto::turned($this->scaled($photo, $scale), $orientation);

        ob_start();
        imagewebp($small, null, 82);

        return ob_get_clean() ?: null;
    }

    /** Keeps what is transparent. */
    private function scaled(GdImage $photo, float $scale): GdImage
    {
        [$width, $height] = [imagesx($photo), imagesy($photo)];
        $small = imagecreatetruecolor(max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)));
        imagealphablending($small, false);
        imagecopyresampled($small, $photo, 0, 0, 0, 0, imagesx($small), imagesy($small), $width, $height);

        return $small;
    }
}

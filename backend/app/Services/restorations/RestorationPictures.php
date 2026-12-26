<?php

namespace App\Services\restorations;

use App\Models\Restoration;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/**
 * The pictures of the restorations, on the private disk: nothing there has a public address. Each
 * restoration has a folder of its own, so deleting it leaves nothing behind.
 */
class RestorationPictures
{
    private const ROOT = 'restorations';

    private const PHOTO = 'photo.jpg';

    private const MASK = 'mask.png';

    /** @return string the new folder's name */
    public function store(UprightPhoto $photo, DamageMask $mask): string
    {
        $folder = (string) Str::uuid();
        try {
            $this->put($folder, self::PHOTO, $photo->jpeg);
            $this->put($folder, self::MASK, $mask->png);
        } catch (Throwable $exception) {
            $this->delete($folder);
            throw $exception;
        }

        return $folder;
    }

    /** The photo as it goes to the engine. */
    public function photo(Restoration $restoration): string
    {
        return $this->get($restoration, 'photo');
    }

    /** The painted damage as it goes to the engine. */
    public function mask(Restoration $restoration): string
    {
        return $this->get($restoration, 'mask');
    }

    /**
     * @param  string  $picture  the engine's PNG; a JPEG of it is a tenth as large on the customer's phone
     * @return ?string the new file's name, or null when that is no picture of the photo's size
     */
    public function storeResult(Restoration $restoration, string $picture): ?string
    {
        $image = @imagecreatefromstring($picture);
        if (! $image || imagesx($image) !== $restoration->width || imagesy($image) !== $restoration->height) {
            return null;
        }
        ob_start();
        imagejpeg($image, null, UprightPhoto::JPEG_QUALITY);
        $file = 'result-'.Str::random(12).'.jpg';
        $this->put($restoration->folder, $file, ob_get_clean());

        return $file;
    }

    /** A result that nobody waits for any more. Storing it may have made the folder of a deleted restoration again. */
    public function deleteResult(Restoration $restoration, string $file): void
    {
        if (Restoration::query()->whereKey($restoration->id)->exists()) {
            $this->disk()->delete(self::ROOT.'/'.$restoration->folder.'/'.$file);
        } else {
            $this->delete($restoration->folder);
        }
    }

    public function delete(string $folder): void
    {
        $this->disk()->deleteDirectory(self::ROOT.'/'.$folder);
    }

    /** @return ?string its path on the private disk, or null when the restoration has no such picture */
    public function path(Restoration $restoration, string $kind): ?string
    {
        $file = match ($kind) {
            'photo' => self::PHOTO,
            'mask' => self::MASK,
            'result' => $restoration->result,
        };

        return $file === null ? null : self::ROOT.'/'.$restoration->folder.'/'.$file;
    }

    private function get(Restoration $restoration, string $kind): string
    {
        return $this->disk()->get($this->path($restoration, $kind)) ?? throw new RuntimeException('A restoration picture is missing.');
    }

    /** The disk answers a failed write with false. */
    private function put(string $folder, string $file, string $contents): void
    {
        if (! $this->disk()->put(self::ROOT.'/'.$folder.'/'.$file, $contents)) {
            throw new RuntimeException('The private disk did not take a restoration picture.');
        }
    }

    private function disk(): Filesystem
    {
        return Storage::disk('local');
    }
}

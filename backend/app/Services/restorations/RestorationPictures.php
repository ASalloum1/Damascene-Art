<?php

namespace App\Services\restorations;

use App\Models\Restoration;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Log;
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

    /** A request writes its files some seconds before the row that owns them. */
    private const LEFTOVER_AFTER_MINUTES = 60;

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

    /** The photo as it goes to the engine, or null when the file is gone. */
    public function photo(Restoration $restoration): ?string
    {
        return $this->disk()->get($this->path($restoration, 'photo'));
    }

    /** The painted damage as it goes to the engine, or null when the file is gone. */
    public function mask(Restoration $restoration): ?string
    {
        return $this->disk()->get($this->path($restoration, 'mask'));
    }

    /**
     * @param  string  $picture  the engine's PNG; a JPEG of it is a quarter as large on the customer's phone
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

    /** What the disk refuses to delete now, `restorations:tidy` deletes later. */
    public function delete(string $folder): void
    {
        $this->disk()->deleteDirectory(self::ROOT.'/'.$folder);
        if ($this->disk()->directoryExists(self::ROOT.'/'.$folder)) {
            Log::error('RestorationPictures.delete: the private disk kept the pictures of a deleted restoration.');
        }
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

    /** @return int how many folders belonged to no restoration */
    public function deleteLeftovers(): int
    {
        $deleted = 0;
        foreach ($this->disk()->directories(self::ROOT) as $directory) {
            $folder = basename($directory);
            if ($this->disk()->lastModified($directory) < now()->subMinutes(self::LEFTOVER_AFTER_MINUTES)->timestamp
                && ! Restoration::query()->where('folder', $folder)->exists()) {
                $this->delete($folder);
                $deleted++;
            }
        }

        return $deleted;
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

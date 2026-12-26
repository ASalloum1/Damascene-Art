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

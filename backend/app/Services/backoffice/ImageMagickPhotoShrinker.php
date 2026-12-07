<?php

namespace App\Services\backoffice;

use RuntimeException;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;

/**
 * Re-encodes a photo as an upright JPEG under a byte limit with the
 * ImageMagick CLI (PHP here has no GD or Imagick extension).
 */
class ImageMagickPhotoShrinker
{
    /** Longest edge to try first, then smaller until the file fits. */
    private const EDGES = [4000, 3000, 2400, 2000, 1600, 1280, 1024];

    /** @return list<string>|null the command prefix, or null when ImageMagick is missing */
    public function binary(): ?array
    {
        $finder = new ExecutableFinder;
        if ($magick = $finder->find('magick')) {
            return [$magick];
        }
        if ($convert = $finder->find('convert')) {
            return [$convert];
        }

        return null;
    }

    /** @return string path of a new temporary JPEG no larger than $maxBytes */
    public function shrink(string $sourcePath, int $maxBytes): string
    {
        $binary = $this->binary();
        if ($binary === null) {
            throw new RuntimeException('ImageMagick (magick or convert) is required to shrink photos above the gallery limit.');
        }

        $base = tempnam(sys_get_temp_dir(), 'owner-photo-');
        @unlink($base);
        $target = $base.'.jpg';
        foreach (self::EDGES as $edge) {
            foreach ([85, 75] as $quality) {
                $process = new Process([
                    ...$binary, $sourcePath.'[0]',
                    '-auto-orient', '-strip',
                    '-resize', "{$edge}x{$edge}>",
                    '-quality', (string) $quality,
                    $target,
                ]);
                $process->setTimeout(120)->mustRun();
                clearstatcache(true, $target);
                if (filesize($target) <= $maxBytes) {
                    return $target;
                }
            }
        }

        @unlink($target);

        throw new RuntimeException('ImageMagickPhotoShrinker could not bring '.basename($sourcePath).' under the size limit.');
    }
}

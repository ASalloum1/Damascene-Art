<?php

namespace Database\Seeders\Demo;

use Closure;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

/**
 * The photos that belong to the demo database, kept in a folder beside it. The application shows
 * files from its public disk, which other databases use too, so they are only ever added there.
 */
final readonly class DemoFiles
{
    public function __construct(private string $folder) {}

    /** What the work stores on the public disk goes into this folder, and nothing else is in it afterwards. */
    public function collect(Closure $work): void
    {
        $shared = Storage::disk('public');
        File::deleteDirectory($this->folder);
        File::ensureDirectoryExists($this->folder);
        Storage::set('public', Storage::build([...config('filesystems.disks.public'), 'root' => $this->folder, 'throw' => true]));
        try {
            $work();
        } finally {
            Storage::set('public', $shared);
        }
    }

    /** Puts back each photo the public disk does not have, or has with another content. */
    public function publish(): void
    {
        $shared = Storage::disk('public');
        foreach (File::allFiles($this->folder) as $file) {
            $path = $file->getRelativePathname();
            if (! $shared->exists($path) || $shared->checksum($path, ['checksum_algo' => 'xxh128']) !== hash_file('xxh128', $file->getPathname())) {
                $shared->writeStream($path, fopen($file->getPathname(), 'rb'));
            }
        }
    }
}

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
    /** This file says that the folder is ours: a build empties it. */
    private const MARK = '.made-by-demo-build';

    public function __construct(private string $folder) {}

    /** @throws CannotBuild when the folder holds anything the demo commands did not make */
    public function refuseUnlessOurs(): void
    {
        if (file_exists($this->folder) && ! is_file("{$this->folder}/".self::MARK)) {
            throw new CannotBuild("{$this->folder} was not made by demo:build, so it stays as it is. Give --database another path.");
        }
    }

    /** What the work stores on the public disk goes into this folder, and nothing else is in it afterwards. */
    public function collect(Closure $work): void
    {
        $this->refuseUnlessOurs();
        $shared = Storage::disk('public');
        File::deleteDirectory($this->folder);
        File::ensureDirectoryExists($this->folder);
        touch("{$this->folder}/".self::MARK);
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
        // The mark is a hidden file, which this list leaves out.
        foreach (File::allFiles($this->folder) as $file) {
            $path = $file->getRelativePathname();
            if (! $shared->exists($path) || $shared->checksum($path, ['checksum_algo' => 'xxh128']) !== hash_file('xxh128', $file->getPathname())) {
                $shared->writeStream($path, fopen($file->getPathname(), 'rb'));
            }
        }
    }
}

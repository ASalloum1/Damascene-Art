<?php

namespace Database\Seeders\Demo;

use App\Services\shared\SmallProductPhotos;
use Closure;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

/**
 * The files that belong to the demo database, kept in a folder beside it: the photos of the products, and the
 * ones people sent in their messages. The application reads them from its own disks, which other databases
 * use too, so they are only ever added there.
 */
final readonly class DemoFiles
{
    /** This file says that the folder is ours: a build empties it. */
    private const MARK = '.made-by-demo-build';

    /** Each disk the application stores files on has a folder of its own in ours. */
    private const DISKS = ['public', 'local'];

    public function __construct(private string $folder) {}

    /** @throws CannotBuild when the folder holds anything the demo commands did not make */
    public function refuseUnlessOurs(): void
    {
        foreach ([$this->folder, $this->unfinished()] as $folder) {
            if (file_exists($folder) && ! is_file("{$folder}/".self::MARK)) {
                throw new CannotBuild("{$folder} was not made by demo:build, so it stays as it is. Give --database another path.");
            }
        }
    }

    /**
     * What the work stores on the application's disks goes into this folder, and nothing else is in it afterwards. When
     * the work breaks off, the folder stays as it was.
     */
    public function collect(Closure $work): void
    {
        $this->refuseUnlessOurs();
        $unfinished = $this->unfinished();
        File::deleteDirectory($unfinished);
        File::ensureDirectoryExists($unfinished);
        touch("{$unfinished}/".self::MARK);
        $shared = [];
        foreach (self::DISKS as $disk) {
            $shared[$disk] = Storage::disk($disk);
            File::ensureDirectoryExists("{$unfinished}/{$disk}");
            Storage::set($disk, Storage::build([...config("filesystems.disks.{$disk}"), 'root' => "{$unfinished}/{$disk}", 'throw' => true]));
        }
        try {
            $work();
        } finally {
            foreach ($shared as $disk => $files) {
                Storage::set($disk, $files);
            }
        }
        File::deleteDirectory($this->folder);
        rename($unfinished, $this->folder);
    }

    /** Where the files stand until the work is done. */
    private function unfinished(): string
    {
        return "{$this->folder}.building";
    }

    /** Puts back each file the application's disks do not have, or have with another content. */
    public function publish(): void
    {
        foreach (self::DISKS as $disk) {
            $shared = Storage::disk($disk);
            foreach (File::allFiles("{$this->folder}/{$disk}") as $file) {
                $path = $file->getRelativePathname();
                $isAnother = ! $shared->exists($path) || $shared->checksum($path, ['checksum_algo' => 'xxh128']) !== hash_file('xxh128', $file->getPathname());
                // Remove old copies first. On failure a retry still sees a different original,
                // even if the two files were written in the same second.
                if (str_starts_with($path, SmallProductPhotos::FOLDER)) {
                    $copies = $this->copiesOfAnother($shared, $path, $isAnother);
                    if ($copies && ! $shared->delete($copies)) {
                        throw new CannotBuild("Could not remove the old copies of {$path} on the {$disk} disk.");
                    }
                }
                if ($isAnother && ! $shared->writeStream($path, fopen($file->getPathname(), 'rb'))) {
                    throw new CannotBuild("Could not publish {$path} on the {$disk} disk.");
                }
            }
        }
    }

    /**
     * The small copies that were made from another photo at this path. Two builds draw the same names, so another order of
     * the products is enough for that, and a copy that is there is never made again.
     *
     * @return list<string>
     */
    private function copiesOfAnother(Filesystem $disk, string $photo, bool $isNew): array
    {
        return array_values(array_filter(SmallProductPhotos::of($photo), fn (string $copy): bool => $disk->exists($copy)
            && ($isNew || $disk->lastModified($copy) < $disk->lastModified($photo))));
    }
}

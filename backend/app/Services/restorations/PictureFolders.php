<?php

namespace App\Services\restorations;

use App\Exceptions\RestorationRefused;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Pictures on the private disk: nothing there has a public address. Each row that has pictures owns one
 * folder, so deleting it leaves nothing behind.
 */
abstract class PictureFolders
{
    /** A request writes its files some seconds before the row that owns them. */
    private const LEFTOVER_AFTER_MINUTES = 60;

    /** The directory that holds these folders and nothing else. */
    abstract protected function root(): string;

    abstract protected function hasOwner(string $folder): bool;

    /**
     * To the picture's owner, or to staff who may see it; the caller has checked that.
     *
     * @param  ?string  $path  on the private disk, or null when the row has no such picture
     */
    protected function answerWith(?string $path): Response
    {
        if ($path === null || ! $this->disk()->exists($path)) {
            throw new RestorationRefused('not_found', 404);
        }

        // BootstrapPortalSession keeps it out of every cache, like all answers to a signed-in person.
        return $this->disk()->response($path, headers: ['X-Content-Type-Options' => 'nosniff']);
    }

    /** What the disk refuses to delete now, `restorations:tidy` deletes later. */
    public function delete(string $folder): void
    {
        $this->disk()->deleteDirectory($this->root().'/'.$folder);
        if ($this->disk()->directoryExists($this->root().'/'.$folder)) {
            Log::error('PictureFolders.delete: the private disk kept pictures that nobody owns any more.', ['root' => $this->root()]);
        }
    }

    /** @return int how many folders had no owner */
    public function deleteLeftovers(): int
    {
        $deleted = 0;
        foreach ($this->disk()->directories($this->root()) as $directory) {
            $folder = basename($directory);
            if ($this->disk()->lastModified($directory) < now()->subMinutes(self::LEFTOVER_AFTER_MINUTES)->timestamp && ! $this->hasOwner($folder)) {
                $this->delete($folder);
                $deleted++;
            }
        }

        return $deleted;
    }

    /**
     * All of them or none.
     *
     * @param  array<string, string>  $files  contents by file name
     * @return string the new folder's name
     */
    protected function putInNewFolder(array $files): string
    {
        $folder = (string) Str::uuid();
        try {
            foreach ($files as $file => $contents) {
                $this->put($folder, $file, $contents);
            }
        } catch (Throwable $exception) {
            $this->delete($folder);
            throw $exception;
        }

        return $folder;
    }

    /** The disk answers a failed write with false. */
    protected function put(string $folder, string $file, string $contents): void
    {
        if (! $this->disk()->put($this->root().'/'.$folder.'/'.$file, $contents)) {
            throw new RuntimeException('The private disk did not take a picture.');
        }
    }

    protected function disk(): Filesystem
    {
        return Storage::disk('local');
    }
}

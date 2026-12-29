<?php

namespace App\Services\shared;

use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Throwable;

class ProductImageCleanupService
{
    public const LOCK_NAME = 'product-image-cleanup';

    public const LOCK_LEASE_SECONDS = 300;

    /** @param array<int,string> $paths */
    public function queue(array $paths): void
    {
        $this->queueOnDisk('local', $paths);
    }

    /** @param array<int,string> $paths */
    public function queuePublicCatalog(array $paths): void
    {
        $canonicalPaths = array_map(fn (string $path): string => ProductImagePath::resolveStoragePath($path), $paths);
        $this->queueOnDisk('public', $canonicalPaths);
    }

    /** @param array<int,string> $paths */
    private function queueOnDisk(string $disk, array $paths): void
    {
        $now = now();
        $records = [];
        foreach (array_unique($paths) as $path) {
            $isManaged = $disk === 'local'
                ? $this->isManagedPrivatePath($path)
                : $disk === 'public' && $this->isManagedPublicCatalogPath($path);
            if (! $isManaged) {
                continue;
            }
            $records[] = [
                'disk' => $disk,
                'path' => $path,
                'attempts' => 0,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        if ($records === []) {
            return;
        }

        DB::table('product_image_cleanup_outbox')->insertOrIgnore($records);
        DB::afterCommit(fn () => app(self::class)->drain());
    }

    /** @return array{processed:int,failed:int,locked:bool} */
    public function drain(int $limit = 100): array
    {
        $lock = Cache::lock(self::LOCK_NAME, self::LOCK_LEASE_SECONDS);
        if (! $lock->get()) {
            return ['processed' => 0, 'failed' => 0, 'locked' => true];
        }

        $processed = 0;
        $failed = 0;
        try {
            while ($processed < $limit) {
                $item = DB::table('product_image_cleanup_outbox')->orderBy('id')->first();
                if (! $item) {
                    break;
                }
                $processed++;

                try {
                    $path = (string) $item->path;
                    if ($item->disk === 'local' && $this->isManagedPrivatePath($path)) {
                        $disk = Storage::disk('local');
                    } elseif ($item->disk === 'public' && $this->isManagedPublicCatalogPath($path)) {
                        if ($this->isPublicCatalogPathReferenced($path)) {
                            DB::table('product_image_cleanup_outbox')->where('id', $item->id)->delete();

                            continue;
                        }
                        $disk = Storage::disk('public');
                    } else {
                        throw new \UnexpectedValueException('The queued image path is outside managed storage.');
                    }
                    if ($disk->exists($path) && ! $disk->delete($path) && $disk->exists($path)) {
                        throw new \RuntimeException('Image deletion returned false.');
                    }
                    if ($item->disk === 'public' && ! $disk->delete(SmallProductPhotos::of($path))) {
                        throw new \RuntimeException('Thumbnail deletion returned false.');
                    }
                    DB::table('product_image_cleanup_outbox')->where('id', $item->id)->delete();
                } catch (Throwable $exception) {
                    DB::table('product_image_cleanup_outbox')->where('id', $item->id)->update([
                        'attempts' => ((int) $item->attempts) + 1,
                        'last_attempted_at' => now(),
                        'last_error' => $exception::class,
                        'updated_at' => now(),
                    ]);
                    Log::warning('ProductImageCleanupService::drain could not remove a managed product image.', [
                        'cleanup_id' => $item->id,
                        'exception' => $exception::class,
                    ]);
                    $failed++;
                    break;
                }
            }
        } finally {
            $lock->release();
        }

        return ['processed' => $processed, 'failed' => $failed, 'locked' => false];
    }

    private function isManagedPrivatePath(string $path): bool
    {
        return ! str_contains($path, '..')
            && ! str_contains($path, '\\')
            && ! str_contains($path, ':')
            && ! str_contains($path, '?')
            && ! str_contains($path, '#')
            && (str_starts_with($path, 'product-request-drafts/')
                || str_starts_with($path, 'scenes/marketing-drafts/'));
    }

    private function isManagedPublicCatalogPath(string $path): bool
    {
        return $path !== ''
            && ! str_contains($path, '..')
            && ! str_contains($path, '\\')
            && ! str_contains($path, ':')
            && ! str_contains($path, '?')
            && ! str_contains($path, '#')
            && (str_starts_with($path, 'product-images/')
                || str_starts_with($path, 'product-marketing-scenes/'));
    }

    private function isPublicCatalogPathReferenced(string $path): bool
    {
        $aliases = [
            $path,
            '/storage/'.$path,
            'storage/'.$path,
            ProductImagePath::url($path),
        ];
        $appUrl = rtrim((string) config('app.url'), '/');
        if ($appUrl !== '') {
            $aliases[] = $appUrl.'/storage/'.$path;
        }

        return ProductImage::query()->whereIn('image_path', array_unique($aliases))->exists();
    }
}

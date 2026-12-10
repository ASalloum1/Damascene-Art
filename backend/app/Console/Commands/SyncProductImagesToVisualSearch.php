<?php

namespace App\Console\Commands;

use App\Exceptions\UnreadableGalleryImageException;
use App\Models\ProductImage;
use App\Services\shared\GalleryImageReader;
use Illuminate\Console\Command;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class SyncProductImagesToVisualSearch extends Command
{
    public const LOCK_NAME = 'product-image-visual-search-outbox';

    public const LOCK_LEASE_SECONDS = 300;

    private const MAX_INDEX_REQUEST_TIMEOUT_SECONDS = 120;

    protected $signature = 'product-images:sync-visual-search {--limit=100 : Maximum pending gallery changes to process}';

    protected $description = 'Synchronize product gallery images with the visual-search index';

    public function __construct(private readonly GalleryImageReader $galleryImageReader)
    {
        parent::__construct();
    }

    public function handle(): int
    {
        $limit = filter_var($this->option('limit'), FILTER_VALIDATE_INT);
        if (! is_int($limit) || $limit < 1 || $limit > 1000) {
            $this->error('The limit must be between 1 and 1000.');

            return self::INVALID;
        }

        $serviceUrl = rtrim((string) config('services.visual_search.url'), '/');
        $failed = 0;
        $processed = 0;
        /** @var array<int, int> $skipped gallery images left pending for the next run */
        $skipped = [];

        while ($processed < $limit) {
            $lock = Cache::lock(self::LOCK_NAME, self::LOCK_LEASE_SECONDS);
            if (! $lock->get()) {
                $this->comment('Another visual-search synchronization is running.');

                break;
            }

            try {
                // Select only after acquiring the lease, so each iteration
                // processes the current outbox revision under the lock.
                $change = DB::table('product_image_visual_search_outbox')
                    ->when($skipped !== [], fn ($query) => $query->whereNotIn('product_image_id', $skipped))
                    ->orderBy('id')
                    ->first();
                if (! $change) {
                    break;
                }
                $processed++;

                if ($serviceUrl === '') {
                    Log::warning('SyncProductImagesToVisualSearch has pending work but no service URL is configured.', [
                        'product_image_id' => $change->product_image_id,
                        'revision' => $change->revision,
                        'action' => $change->action,
                    ]);
                    $this->error('VISUAL_SEARCH_SERVICE_URL is required while gallery index changes are pending.');
                    $failed++;

                    break;
                }

                try {
                    $response = $this->deliver($serviceUrl, $change);
                } catch (UnreadableGalleryImageException $exception) {
                    // Only this image is affected, so later images still sync.
                    // It stays pending and is retried on the next run.
                    Log::warning('SyncProductImagesToVisualSearch skipped a gallery image it could not read.', [
                        'product_image_id' => $change->product_image_id,
                        'revision' => $change->revision,
                        'action' => $change->action,
                        'reason' => $exception->getMessage(),
                    ]);
                    $skipped[] = (int) $change->product_image_id;
                    $failed++;

                    continue;
                } catch (Throwable $exception) {
                    Log::warning('SyncProductImagesToVisualSearch could not deliver a gallery change.', [
                        'product_image_id' => $change->product_image_id,
                        'revision' => $change->revision,
                        'action' => $change->action,
                        'exception' => $exception::class,
                    ]);
                    $failed++;

                    break;
                }

                if ($response === null) {
                    // This stable ID no longer has a gallery row. Persist a
                    // newer delete tombstone, then deliver it on the next run.
                    DB::table('product_image_visual_search_outbox')
                        ->where('product_image_id', $change->product_image_id)
                        ->where('revision', $change->revision)
                        ->where('action', 'upsert')
                        ->update([
                            'revision' => $change->revision + 1,
                            'action' => 'delete',
                            'updated_at' => now(),
                        ]);

                    continue;
                }

                if (! $response->successful()) {
                    Log::warning('SyncProductImagesToVisualSearch received an unsuccessful response.', [
                        'product_image_id' => $change->product_image_id,
                        'revision' => $change->revision,
                        'action' => $change->action,
                        'status' => $response->status(),
                    ]);
                    $failed++;

                    break;
                }

                DB::table('product_image_visual_search_outbox')
                    ->where('product_image_id', $change->product_image_id)
                    ->where('revision', $change->revision)
                    ->where('action', $change->action)
                    ->delete();
            } finally {
                $lock->release();
            }
        }

        if ($failed > 0) {
            $this->error("{$failed} visual-search update(s) remain pending.");

            return self::FAILURE;
        }

        return self::SUCCESS;
    }

    /** Return null when an upsert became a delete before delivery. */
    private function deliver(string $serviceUrl, object $change): ?Response
    {
        if ($change->action === 'delete') {
            return $this->visualSearchClient()
                ->delete($serviceUrl.'/api/v1/index/'.$change->product_image_id.'?revision='.$change->revision);
        }

        if ($change->action !== 'upsert') {
            throw new \UnexpectedValueException('Unknown visual-search outbox action.');
        }

        $image = ProductImage::query()->find($change->product_image_id);
        if (! $image) {
            return null;
        }

        ['bytes' => $bytes, 'mime' => $mime, 'extension' => $extension] = $this->galleryImageReader->read($image);

        return $this->visualSearchClient()
            ->attach('file', $bytes, 'product-image-'.$image->id.'.'.$extension, ['Content-Type' => $mime])
            ->post($serviceUrl.'/api/v1/index/add', [
                'item_id' => $image->id,
                'revision' => $change->revision,
            ]);
    }

    private function visualSearchClient(): PendingRequest
    {
        return Http::connectTimeout(3)
            ->timeout($this->visualSearchRequestTimeout())
            ->withHeaders(['X-API-Key' => (string) config('services.visual_search.api_key', '')]);
    }

    private function visualSearchRequestTimeout(): int
    {
        return min(
            max(1, (int) config('services.visual_search.timeout', 30)),
            self::MAX_INDEX_REQUEST_TIMEOUT_SECONDS,
        );
    }
}

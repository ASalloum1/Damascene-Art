<?php

namespace App\Jobs;

use App\Services\search\ProductSearchIndex;
use App\Services\search\SearchEngineUnavailable;
use Illuminate\Bus\UniqueLock;
use Illuminate\Contracts\Cache\Repository;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Brings the search engine's index up to date in the background (ADR 0062). It compares the
 * whole shop, so one waiting job covers any number of saves, and a save during a run queues
 * the next one. While the engine does not answer it stays in the queue and asks again every
 * minute: the index catches up without anybody's help.
 */
class SyncProductSearch implements ShouldBeUniqueUntilProcessing, ShouldQueue
{
    use Queueable;

    private const ASK_AGAIN_SECONDS = 60;

    /** An outage may take any number of attempts; three errors of our own end the job. */
    public int $tries = 0;

    public int $maxExceptions = 3;

    public int $backoff = 60;

    public int $timeout = 180;

    /** Without a worker, or after a lost job, a later save queues another one. */
    public int $uniqueFor = 3600;

    /** After every change of what customers can find. Nothing to do without an engine. */
    public static function whenConfigured(): void
    {
        if (ProductSearchIndex::configured()) {
            self::dispatch()->afterCommit();
        }
    }

    public function handle(ProductSearchIndex $index, Repository $cache): void
    {
        try {
            $index->sync();
        } catch (SearchEngineUnavailable) {
            // The lock ended when this run started. A save since then has queued its own job.
            if ((new UniqueLock($cache))->acquire($this)) {
                $this->release(self::ASK_AGAIN_SECONDS);
            }
        }
    }
}

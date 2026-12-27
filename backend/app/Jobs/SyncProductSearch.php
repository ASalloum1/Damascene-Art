<?php

namespace App\Jobs;

use App\Services\search\ProductSearchIndex;
use App\Services\search\SearchEngineUnavailable;
use Illuminate\Bus\UniqueLock;
use Illuminate\Contracts\Cache\Repository;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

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

    /** Below the queue's retry_after, which would start the job a second time. */
    public int $timeout = 80;

    /** After a job that was lost, with the queue's table for example, a later save queues another one. */
    public int $uniqueFor = 300;

    /**
     * After every change of what customers can find, once it is committed. Nothing to do without an
     * engine. A transaction for one write: in a queued job only that leaves staff requests alone.
     * The change is saved by then, so a queue that refuses the job is an error for the log only.
     */
    public static function whenConfigured(): void
    {
        if (ProductSearchIndex::configured()) {
            DB::afterCommit(function (): void {
                try {
                    DB::transaction(function (): void {
                        self::dispatch();
                    });
                } catch (Throwable $exception) {
                    $job = new self;
                    (new UniqueLock($job->uniqueVia()))->release($job);
                    report($exception);
                }
            });
        }
    }

    /** Previews and tests run beside the shop, each with its own database and index. */
    public function uniqueId(): string
    {
        return ProductSearchIndex::name();
    }

    /**
     * In files: the lock is asked for with almost every save, so it stays out of the shop's
     * database, where PostgreSQL would also end the whole transaction over a lock that is taken.
     */
    public function uniqueVia(): Repository
    {
        return Cache::store('file');
    }

    public function handle(ProductSearchIndex $index): void
    {
        try {
            $index->sync();
        } catch (SearchEngineUnavailable $exception) {
            if ($this->attempts() === 1) {
                Log::warning('SyncProductSearch::handle waits for the search engine; the database answers.', ['reason' => $exception->getMessage()]);
            }
            // The lock ended when this run started. A save since then has queued its own job.
            if ((new UniqueLock($this->uniqueVia()))->acquire($this)) {
                $this->release(self::ASK_AGAIN_SECONDS);
            }
        }
    }
}

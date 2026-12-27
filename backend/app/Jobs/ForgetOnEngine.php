<?php

namespace App\Jobs;

use App\Services\restorations\MosaicEngine;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * The owner deleted a picture while the engine worked on it: the engine stops and drops it (#414). A
 * request never waits for the engine, so this is a job. An engine that stays away has lost its pictures
 * with its memory, so the job then ends without a failure.
 */
class ForgetOnEngine implements ShouldQueue
{
    use Queueable;

    private const ATTEMPTS = 5;

    private const SECONDS_BETWEEN = 20;

    /** Counted here, because the last attempt is no failure. */
    public int $tries = 0;

    public int $timeout = 30;

    public function __construct(public readonly string $engineJobId) {}

    public function handle(MosaicEngine $engine): void
    {
        if (! $engine->forget($this->engineJobId) && $this->attempts() < self::ATTEMPTS) {
            $this->release(self::SECONDS_BETWEEN);
        }
    }
}

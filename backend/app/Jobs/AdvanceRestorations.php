<?php

namespace App\Jobs;

use App\Services\restorations\RestorationLine;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

/**
 * One step of the restorations' line, again and again until no picture is left (RestorationLine).
 *
 * It releases itself and never dispatches its successor: the database queue puts a released job back in
 * one transaction, and gives a job whose worker was killed to the next worker after `retry_after`
 * (Illuminate\Queue\DatabaseQueue). So the line survives a killed worker.
 */
class AdvanceRestorations implements ShouldQueue
{
    use Queueable;

    /** No limit: each step is an attempt. This wins over the worker's --tries (Illuminate\Queue\Worker). */
    public int $tries = 0;

    /** Longer than all of a step's calls to the engine, and below the queue's `retry_after`. */
    public int $timeout = 60;

    public function __construct(public readonly string $token) {}

    public function handle(RestorationLine $line): void
    {
        if (! $line->isMovedBy($this->token)) {
            return;
        }
        $seconds = $line->step();
        if ($seconds === null) {
            return;
        }
        $steppedAt = now();
        DB::transaction(function () use ($line, $seconds, $steppedAt): void {
            if ($line->noteStep($this->token, $steppedAt)) {
                $this->release($seconds);
            }
        });
    }

    /** The queue gives up a job that it could not even take, for instance while SQLite was busy (ADR 0054). */
    public function failed(): void
    {
        $line = app(RestorationLine::class);
        if ($line->isMovedBy($this->token)) {
            DB::transaction($line->start(...));
        }
    }
}

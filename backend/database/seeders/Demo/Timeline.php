<?php

namespace Database\Seeders\Demo;

use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Carbon;
use RuntimeException;
use SplPriorityQueue;

/**
 * Plays the shop's events in the order of their times, each with the application's clock at its own
 * moment. An event can plan the ones that follow it. What is planned after the last moment stays
 * undone, so orders and transfers are left at every stage as in a working shop.
 */
final class Timeline
{
    /** @var SplPriorityQueue<array{int, int}, array{CarbonImmutable, Closure}> */
    private SplPriorityQueue $events;

    private int $planned = 0;

    private ?CarbonImmutable $reached = null;

    public function __construct(public readonly CarbonImmutable $end)
    {
        $this->events = new SplPriorityQueue;
    }

    public function at(CarbonImmutable $moment, Closure $event): void
    {
        if ($this->reached?->greaterThan($moment)) {
            throw new RuntimeException("An event at {$moment} was planned when the clock was already at {$this->reached}.");
        }
        // The queue gives the highest priority first, and leaves the order of equal ones open.
        $this->events->insert([$moment, $event], [-$moment->getTimestamp(), -$this->planned++]);
    }

    public function run(): void
    {
        try {
            while (! $this->events->isEmpty()) {
                [$moment, $event] = $this->events->extract();
                if ($moment->greaterThan($this->end)) {
                    break;
                }
                $this->reached = $moment;
                // The application keeps its times in UTC.
                Carbon::setTestNow($moment->utc());
                $event();
            }
        } finally {
            Carbon::setTestNow();
        }
    }
}

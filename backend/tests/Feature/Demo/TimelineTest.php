<?php

namespace Tests\Feature\Demo;

use Carbon\CarbonImmutable;
use Database\Seeders\Demo\Timeline;
use RuntimeException;
use Tests\TestCase;

/** The clock that walks the demo shop from its first day to today (#420). */
class TimelineTest extends TestCase
{
    /** @var list<string> */
    private array $seen = [];

    public function test_each_event_happens_at_its_own_time_and_can_plan_later_ones(): void
    {
        $timeline = new Timeline(CarbonImmutable::parse('2026-12-26 18:00'));
        $timeline->at(CarbonImmutable::parse('2026-12-02 12:00'), fn () => $this->note('sale'));
        $timeline->at(CarbonImmutable::parse('2026-12-01 09:00'), function () use ($timeline): void {
            $this->note('order');
            $timeline->at(now()->toImmutable()->addDay(), fn () => $this->note('shipped'));
        });
        $timeline->at(CarbonImmutable::parse('2026-12-02 12:00'), fn () => $this->note('second sale of the minute'));

        $timeline->run();

        $this->assertSame([
            '2026-12-01 09:00 order',
            '2026-12-02 09:00 shipped',
            '2026-12-02 12:00 sale',
            '2026-12-02 12:00 second sale of the minute',
        ], $this->seen);
    }

    public function test_what_is_planned_after_the_last_moment_has_not_happened_yet(): void
    {
        $timeline = new Timeline(CarbonImmutable::parse('2026-12-26 18:00'));
        $timeline->at(CarbonImmutable::parse('2026-12-26 18:00'), fn () => $this->note('on time'));
        $timeline->at(CarbonImmutable::parse('2026-12-26 18:01'), fn () => $this->note('too late'));

        $timeline->run();

        $this->assertSame(['2026-12-26 18:00 on time'], $this->seen);
    }

    public function test_the_past_cannot_be_changed(): void
    {
        $timeline = new Timeline(CarbonImmutable::parse('2026-12-26 18:00'));
        $timeline->at(CarbonImmutable::parse('2026-12-02 12:00'), fn () => $timeline->at(CarbonImmutable::parse('2026-12-01 12:00'), fn () => $this->note('never')));

        $this->expectException(RuntimeException::class);
        $timeline->run();
    }

    public function test_the_real_clock_is_back_after_the_walk_even_when_an_event_fails(): void
    {
        foreach ([fn () => $this->note('fine'), fn () => throw new RuntimeException('no stock')] as $event) {
            $timeline = new Timeline(CarbonImmutable::parse('2026-12-26 18:00'));
            $timeline->at(CarbonImmutable::parse('2026-12-02 12:00'), $event);
            rescue(fn () => $timeline->run(), report: false);

            $this->assertFalse(now()->hasTestNow());
        }
    }

    private function note(string $what): void
    {
        $this->seen[] = now()->format('Y-m-d H:i ').$what;
    }
}

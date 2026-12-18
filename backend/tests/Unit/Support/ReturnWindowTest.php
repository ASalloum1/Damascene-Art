<?php

namespace Tests\Unit\Support;

use App\Support\ReturnWindow;
use Carbon\CarbonImmutable;
use Tests\TestCase;

class ReturnWindowTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        config(['app.site_timezone' => 'Asia/Damascus']);
    }

    public function test_a_purchase_late_on_the_site_day_stays_open_until_the_end_of_the_third_day_after_it(): void
    {
        $start = $this->site('2026-12-18 23:59:00');

        $this->assertTrue(ReturnWindow::endsAt($start)->equalTo($this->site('2026-12-21 23:59:59.999999')));
        $this->assertSame('UTC', ReturnWindow::endsAt($start)->timezoneName);
        $this->assertTrue(ReturnWindow::isOpen($start, $this->site('2026-12-21 23:59:59')));
        $this->assertFalse(ReturnWindow::isOpen($start, $this->site('2026-12-22 00:00:00')));
    }

    public function test_a_purchase_just_after_site_midnight_counts_from_the_site_day_not_the_utc_day(): void
    {
        // 00:01 in Damascus is still the previous day in UTC.
        $start = $this->site('2026-12-19 00:01:00');
        $this->assertSame('2026-12-18', $start->utc()->toDateString());

        $this->assertTrue(ReturnWindow::isOpen($start, $this->site('2026-12-22 23:59:59')));
        $this->assertFalse(ReturnWindow::isOpen($start, $this->site('2026-12-23 00:00:00')));
    }

    public function test_the_list_lower_bound_agrees_with_is_open(): void
    {
        $now = $this->site('2026-12-21 23:59:59');
        $opensFrom = ReturnWindow::opensFrom($now);

        $this->assertTrue($opensFrom->equalTo($this->site('2026-12-18 00:00:00')));
        $this->assertSame('UTC', $opensFrom->timezoneName);

        $firstOpen = $this->site('2026-12-18 00:00:00');
        $lastClosed = $this->site('2026-12-17 23:59:59');
        $this->assertTrue($firstOpen->greaterThanOrEqualTo($opensFrom));
        $this->assertTrue(ReturnWindow::isOpen($firstOpen, $now));
        $this->assertTrue($lastClosed->lessThan($opensFrom));
        $this->assertFalse(ReturnWindow::isOpen($lastClosed, $now));
    }

    public function test_it_defaults_to_the_current_time(): void
    {
        CarbonImmutable::setTestNow($this->site('2026-12-21 12:00:00'));

        try {
            $this->assertTrue(ReturnWindow::isOpen($this->site('2026-12-18 08:00:00')));
            $this->assertFalse(ReturnWindow::isOpen($this->site('2026-12-17 08:00:00')));
            $this->assertTrue(ReturnWindow::opensFrom()->equalTo($this->site('2026-12-18 00:00:00')));
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    private function site(string $time): CarbonImmutable
    {
        return CarbonImmutable::parse($time, 'Asia/Damascus');
    }
}

<?php

namespace Tests\Feature\Demo;

use Carbon\CarbonImmutable;
use Database\Seeders\Demo\Demand;
use Database\Seeders\Demo\Dice;
use Database\Seeders\Demo\ShopCalendar;
use Database\Seeders\Demo\ShopPlan;
use IntlCalendar;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\TestCase;

/** How much the demo shop sells in each month of its year (#420). */
class DemandTest extends TestCase
{
    /** Invoices of each branch and online orders, which give the months the size the owner approved: see DemoShopStoryTest. */
    private const APPROVED = [
        '2026-09' => ['hamidiyah' => 45, 'salihiyah' => 29, 'bab-sharqi' => 14, 'online' => 25],
        '2026-10' => ['hamidiyah' => 33, 'salihiyah' => 22, 'bab-sharqi' => 10, 'online' => 19],
        '2026-11' => ['hamidiyah' => 59, 'salihiyah' => 39, 'bab-sharqi' => 21, 'online' => 39],
        '2026-12' => ['hamidiyah' => 61, 'salihiyah' => 40, 'bab-sharqi' => 23, 'online' => 32],
    ];

    public function test_the_approved_months_stay_as_they_are_on_every_day_of_the_defense(): void
    {
        foreach (['2026-12-27 20:00', '2027-01-09 09:00'] as $now) {
            foreach (self::APPROVED as $month => $sales) {
                $this->assertEquals($sales, $this->salesIn($now, $month), "{$month}, built on {$now}");
            }
        }
    }

    public function test_the_story_begins_a_year_before_this_month_and_the_shop_has_grown_since(): void
    {
        $calendar = new ShopCalendar(CarbonImmutable::parse('2026-12-27 20:00', 'Asia/Damascus'));

        $this->assertSame('2025-12-01', $calendar->firstDay->toDateString());
        foreach ($this->salesIn('2026-12-27 20:00', '2025-12') as $place => $sales) {
            $this->assertLessThan(0.7 * self::APPROVED['2026-12'][$place], $sales);
            $this->assertGreaterThan(5, $sales);
        }
    }

    public function test_the_days_before_a_feast_are_strong_and_the_feast_itself_is_quiet(): void
    {
        $sales = $this->perDay('2026-12-27 20:00', 'salihiyah', '2026-03');

        // Mother's Day is on the 21st and the Eid on the 20th; the first days of the month are still Ramadan.
        $this->assertGreaterThan(3 * array_sum(array_slice($sales, 0, 7)), array_sum(array_slice($sales, 13, 6)));
        $this->assertLessThan(array_sum(array_slice($sales, 13, 3)), array_sum(array_slice($sales, 20, 3)));
    }

    #[RequiresPhpExtension('intl')]
    public function test_the_dates_of_the_feasts_are_the_ones_of_the_calendar(): void
    {
        $feasts = ShopPlan::fromFile()->feasts;
        foreach (['ramadan' => [9, 1], 'eid-al-fitr' => [10, 1], 'eid-al-adha' => [12, 10]] as $feast => [$month, $day]) {
            $dates = array_map(function (int $year) use ($month, $day): string {
                $calendar = IntlCalendar::createInstance('Asia/Damascus', 'en_US@calendar=islamic-umalqura');
                $calendar->clear();
                $calendar->setDateTime($year, $month - 1, $day, 12, 0);

                return $calendar->toDateTime()->format('Y-m-d');
            }, range(1446, 1450));
            $this->assertSame($dates, $feasts[$feast]);
        }
    }

    /** @return array<string, int> */
    private function salesIn(string $now, string $month): array
    {
        [$demand, $index] = $this->demand($now, $month);

        return array_map(fn (array $months): int => $months[$index], $demand->sales);
    }

    /** @return list<int> the sales of each day of the month, 40 months alike put together so that chance evens out */
    private function perDay(string $now, string $place, string $month): array
    {
        [$demand, $index] = $this->demand($now, $month);
        $days = array_fill(1, 31, 0);
        foreach (range(1, 40) as $time) {
            foreach ($demand->moments($place, $index, ShopCalendar::OFFICE_HOURS, new Dice("month {$time}")) as $moment) {
                $days[$moment->day]++;
            }
        }

        return array_values($days);
    }

    /** @return array{Demand, int} */
    private function demand(string $now, string $month): array
    {
        $calendar = new ShopCalendar(CarbonImmutable::parse($now, 'Asia/Damascus'));
        $months = array_map(fn (CarbonImmutable $first): string => $first->format('Y-m'), $calendar->months());

        return [new Demand(ShopPlan::fromFile(), $calendar), array_search($month, $months, true)];
    }
}

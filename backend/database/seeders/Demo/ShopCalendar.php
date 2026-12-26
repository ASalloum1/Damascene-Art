<?php

namespace Database\Seeders\Demo;

use App\Support\BusinessDay;
use Carbon\CarbonImmutable;

/** The days of the story in the store's own time: three full months, then this month up to now. */
final readonly class ShopCalendar
{
    /** The full months before the running one; the plan's `months` holds one figure more. */
    public const FULL_MONTHS = 3;

    public const OFFICE_HOURS = ['opens' => '09:00', 'closes' => '18:00'];

    /** Customers use the website from morning until late in the evening. */
    public const ONLINE_HOURS = ['opens' => '09:00', 'closes' => '23:30'];

    /** A morning build still shows a day with work in it, so its hours are pulled together to this many. */
    private const SHORTEST_DAY_HOURS = 2;

    public CarbonImmutable $now;

    public CarbonImmutable $firstDay;

    public CarbonImmutable $today;

    public function __construct(CarbonImmutable $now)
    {
        $this->now = $now->setTimezone(BusinessDay::timezone())->startOfSecond();
        $this->today = $this->now->startOfDay();
        $this->firstDay = $this->today->startOfMonth()->subMonths(self::FULL_MONTHS);
    }

    /** @return list<CarbonImmutable> */
    public function days(): array
    {
        $days = [];
        for ($day = $this->firstDay; $day <= $this->today; $day = $day->addDay()) {
            $days[] = $day;
        }

        return $days;
    }

    /** @return list<CarbonImmutable> the first day of each month of the story */
    public function months(): array
    {
        return array_map(fn (int $month): CarbonImmutable => $this->firstDay->addMonths($month), range(0, self::FULL_MONTHS));
    }

    /**
     * Spreads the events of a month over its days, more on the strong weekdays and no two weeks alike.
     *
     * @param  list<int|float>  $pace  how strong each weekday is, Saturday first
     * @param  array{opens: string, closes: string}  $hours
     * @return list<CarbonImmutable> the moment of each event, not in order
     */
    public function spread(int $events, CarbonImmutable $month, array $pace, array $hours, Dice $dice): array
    {
        $strength = [];
        for ($day = $month; $day->isSameMonth($month); $day = $day->addDay()) {
            // Carbon's week starts on Sunday.
            $strength[$day->toDateString()] = $pace[($day->dayOfWeek + 1) % 7] * $dice->between(45, 155);
        }
        $moments = [];
        for ($event = 0; $event < $events; $event++) {
            $day = CarbonImmutable::parse($dice->weighted($strength), BusinessDay::timezone());
            $moments[] = $this->during($day, $dice->share(), $hours);
        }

        return $moments;
    }

    public function daysAgo(int $days): CarbonImmutable
    {
        return $this->today->subDays($days);
    }

    /**
     * A moment between opening (0) and closing (1). Today's hours end now at the latest, so the work of
     * today is the same whatever the hour of the build is.
     *
     * @param  array{opens: string, closes: string}  $hours
     */
    public function during(CarbonImmutable $day, float $share, array $hours = self::OFFICE_HOURS): CarbonImmutable
    {
        $opens = $day->setTimeFromTimeString($hours['opens']);
        $closes = $day->setTimeFromTimeString($hours['closes']);
        if ($day->equalTo($this->today) && $closes > $this->now) {
            $closes = $this->now;
            $opens = $opens->min($closes->subHours(self::SHORTEST_DAY_HOURS))->max($day);
        }

        return $opens->addSeconds((int) round($opens->diffInSeconds($closes) * $share));
    }
}

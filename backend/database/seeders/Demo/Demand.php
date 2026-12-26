<?php

namespace Database\Seeders\Demo;

use Carbon\CarbonImmutable;

/** What the shop expects to sell in each month of the story: the season, the feasts, and how well the shop is known by then. */
final class Demand
{
    /** From this month of the story on the shop is as well known as today. */
    private const KNOWN_FROM = 8;

    /** The warehouse holds a little more than what every place will ask for: this many times, and these pieces. */
    private const RESERVE = 1.4;

    private const RESERVE_PIECES = 5;

    /** @var array<string, array<string, float>> how many times its usual sales a place has on a day near a feast */
    private array $feasts = [];

    /** @var array<string, list<int>> the sales of a place in each month of the story, the running month at its full pace */
    public private(set) array $sales = [];

    /** @var list<list<string>> the products the shop has by the end of each month */
    private array $offered = [];

    public function __construct(private readonly ShopPlan $plan, private readonly ShopCalendar $calendar)
    {
        foreach ($plan->feastDays as [$feast, $from, $to, $strength]) {
            foreach ($plan->feasts[$feast] as $date) {
                foreach (range($from, $to) as $after) {
                    $day = CarbonImmutable::parse($date)->addDays($after)->toDateString();
                    foreach ($strength as $place => $times) {
                        $this->feasts[$place][$day] = ($this->feasts[$place][$day] ?? 1.0) * $times;
                    }
                }
            }
        }
        $arrivals = $plan->arrivals();
        foreach ($calendar->months() as $month) {
            $this->offered[] = array_values(array_filter(
                array_keys($plan->products),
                fn (string $product): bool => ! isset($arrivals[$product]) || $calendar->daysAgo($arrivals[$product]) < $month->addMonth(),
            ));
        }
        foreach ($plan->sales as $place => $sales) {
            foreach ($calendar->months() as $index => $month) {
                $known = $sales['at_first'] + (1 - $sales['at_first']) * min(1, $index / self::KNOWN_FROM);
                $days = array_map(fn (int $day): float => $this->aroundFeasts($place, $month->addDays($day)), range(0, $month->daysInMonth - 1));
                $this->sales[$place][$index] = (int) round($sales['year'][$month->month - 1] * $known * array_sum($days) / count($days));
            }
        }
    }

    /**
     * The moments of a place's sales in a month: more on its strong weekdays and before a feast, and no two weeks alike.
     *
     * @param  array{opens: string, closes: string}  $hours
     * @return list<CarbonImmutable> not in order
     */
    public function moments(string $place, int $month, array $hours, Dice $dice): array
    {
        $first = $this->calendar->months()[$month];
        $strength = [];
        foreach (range(0, $first->daysInMonth - 1) as $number) {
            $day = $first->addDays($number);
            // Carbon's week starts on Sunday, and the plan's on Saturday.
            $strength[$number] = $this->plan->sales[$place]['pace'][($day->dayOfWeek + 1) % 7] * $this->aroundFeasts($place, $day) * $dice->between(45, 155);
        }
        $moments = [];
        for ($sale = 0; $sale < $this->sales[$place][$month]; $sale++) {
            $moments[] = $this->calendar->during($first->addDays($dice->weighted($strength)), $dice->share(), $hours);
        }

        return $moments;
    }

    /** Pieces of the product a place expects to sell in one full month. */
    public function pieces(string $product, string $place, int $month): float
    {
        return in_array($product, $this->offered[$month], true)
            ? $this->sales[$place][$month] * $this->plan->piecesPerCustomer($product, $place, $this->offered[$month])
            : 0;
    }

    /** What the warehouse wants to hold at the start of a month. A product that ends gets no reserve. */
    public function warehouseStock(string $product, int $month): int
    {
        $pieces = array_sum(array_map(fn (string $place): float => $this->pieces($product, $place, $month), array_keys($this->sales)));

        return (int) ceil($this->plan->products[$product]['ends'] === null ? $pieces * self::RESERVE + self::RESERVE_PIECES : $pieces);
    }

    private function aroundFeasts(string $place, CarbonImmutable $day): float
    {
        return $this->feasts[$place][$day->toDateString()] ?? 1.0;
    }
}

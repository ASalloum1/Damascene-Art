<?php

namespace Database\Seeders\Demo;

use App\Services\treasury\FinancialReportService;
use Carbon\CarbonImmutable;

/**
 * The cash of the shop is counted: every branch at the end of its week, and the admin once a month at the
 * online store. What is missing or too much is settled the next morning, most of the time.
 */
final readonly class CashCounts
{
    /** Of a hundred counts of a branch, how many do not fit. */
    private const WRONG = 9;

    /** @var array<string, mixed> */
    private array $words;

    public function __construct(private ShopFloor $floor)
    {
        $this->words = require database_path('demo/treasury.php');
    }

    /**
     * The last count is at the end of a branch's last working day: a sale after a count changes the balance, and
     * the admin's page asks about every such change. The last one of the first branch is short, and
     * nobody has settled it yet.
     */
    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        $first = $this->floor->branches()[0];
        // This one is settled too, and the admin takes that back: see TreasuryEvents.
        $right = array_find($this->words['taken_back'], fn (array $mistake): bool => $mistake['what'] === 'variance_adjustment');
        foreach ($this->floor->branches() as $branch) {
            foreach (range(0, count($calendar->days()) - 1, 7) as $daysAgo) {
                $day = $this->floor->workingDayBefore($branch, $calendar->daysAgo($daysAgo));
                if ($day->lessThan($calendar->firstDay)) {
                    continue;
                }
                $dice = new Dice("count {$branch} {$day->toDateString()}");
                $isRight = $branch === $right['place'] && $daysAgo === $right['counted'];
                $difference = match (true) {
                    $daysAgo === 0 => $branch === $first ? -12_00 : 0,
                    $isRight => $right['difference'],
                    default => $this->difference($dice),
                };
                $this->floor->at($branch, $day, 1, fn () => $this->count($branch, $difference, $isRight || $dice->happens(80), $dice));
            }
        }
        foreach ($calendar->months() as $month) {
            $dice = new Dice("count online {$month->format('Y-m')}");
            $day = $this->floor->workingDay(ShopFloor::ONLINE, $month->addDays(3));
            $this->floor->at(ShopFloor::ONLINE, $day, 0.95, fn () => $this->countOnline($this->difference($dice), $month));
        }
    }

    private function difference(Dice $dice): int
    {
        return $dice->happens(self::WRONG) ? ($dice->happens(70) ? -1 : 1) * $dice->between(4, 50) * 50 : 0;
    }

    private function count(string $branch, int $difference, bool $isSettled, Dice $dice): void
    {
        $expected = $this->floor->cash($branch);
        if ($expected + $difference < 0) {
            return;
        }
        $count = app(FinancialReportService::class)->recordCount($this->floor->keeperOf($branch), Money::text($expected + $difference), Money::text($expected))['count'];
        if ($difference !== 0 && $isSettled) {
            $reason = $dice->pick($this->words[$difference < 0 ? 'short' : 'over']);
            $this->floor->timeline->at($this->floor->nextTime(ShopFloor::WAREHOUSE, CarbonImmutable::now(), 0.1), fn () => $this->settle($branch, $count['id'], $reason));
        }
    }

    private function countOnline(int $difference, CarbonImmutable $month): void
    {
        $expected = $this->floor->cash(ShopFloor::ONLINE);
        $count = app(FinancialReportService::class)->recordManagementCount($this->floor->admin(), [
            'store_id' => $this->floor->place(ShopFloor::ONLINE)->id, 'actual_amount' => Money::text(max(0, $expected + $difference)), 'expected_balance' => Money::text($expected),
            'idempotency_key' => "demo-count-online-{$month->format('Y-m')}",
        ])['count'];
        if ($difference !== 0) {
            $this->settle(ShopFloor::ONLINE, $count['id'], $this->words[$difference < 0 ? 'short' : 'over'][0]);
        }
    }

    private function settle(string $place, int $count, string $reason): void
    {
        app(FinancialReportService::class)->adjustTreasuryVariance($this->floor->admin(), [
            'count_id' => $count, 'expected_balance' => Money::text($this->floor->cash($place)), 'reason' => $reason, 'idempotency_key' => "demo-variance-{$count}",
        ]);
    }
}

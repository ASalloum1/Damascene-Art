<?php

namespace App\Services\treasury;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;

/**
 * The sales of a report's period beside the ones before it: the totals, one point for each hour, day or week, and
 * each site on its own (#404). The report page draws it as it is, so no sum is worked out a second time in the browser.
 *
 * Net is the report's own rule: online orders that are neither cancelled nor refused less every refund of an online
 * order, whichever store paid it, plus in-store sales less their returns. A branch therefore counts only its own sales
 * and returns, and what it paid for the online store stays out.
 *
 * What a period is compared with:
 * - one day: the same weekday of the week before;
 * - days from the first of a month: the same days of the month before, and a whole month with the whole month;
 * - any other days: as many days right before them.
 * A period that ends today is still running, so the earlier one stops at the same clock time.
 */
class SalesOverviewService
{
    /** Up to this many days each day has its own point; a longer period goes by weeks. */
    private const MOST_DAYS = 62;

    /** Past this it is only its totals: nobody reads that many bars, and a mistyped year would ask for thousands. */
    private const MOST_WEEKS = 106;

    /**
     * @return array<string, mixed>
     *
     * @scramble-return array{
     *     step: 'hour'|'day'|'week', sales_amount: string, refunds_amount: string, net_amount: string, sales_count: int,
     *     average_amount: string|null, refund_percent: float|null,
     *     before: array{
     *         rule: 'weekday'|'month'|'days', from: string, to: string, until: string|null, recorded_from: string|null,
     *         sales_amount: string, refunds_amount: string, net_amount: string, sales_count: int,
     *         average_amount: string|null, refund_percent: float|null,
     *     }|null,
     *     change: array{amount: string, percent: int|null}|null,
     *     points: list<array{
     *         key: string|null, sales_amount: string|null, refunds_amount: string|null, net_amount: string|null, sales_count: int,
     *         before_key: string|null, before_sales_amount: string|null, before_net_amount: string|null,
     *         change: array{amount: string, percent: int|null}|null,
     *     }>,
     *     sites?: list<array{
     *         store: array{id: int, name: string, kind: string}, sales_amount: string, refunds_amount: string, net_amount: string,
     *         sales_count: int, average_amount: string|null, refund_percent: float|null, share_percent: int|null,
     *         before_net_amount: string|null, change: array{amount: string, percent: int|null}|null,
     *         points: list<array{key: string|null, sales_amount: string|null, before_key: string|null, before_sales_amount: string|null}>,
     *     }>,
     * }
     */
    public function between(string $from, string $to, CarbonImmutable $now, ?Store $online, ?Store $selected, bool $withOnline, bool $withBranches, bool $bySite): array
    {
        $first = BusinessDay::fromDate($from)->start;
        $last = BusinessDay::fromDate($to)->start;
        $clock = $now->setTimezone(BusinessDay::timezone());
        $running = $last->isSameDay($clock);
        $step = match (true) {
            $first->isSameDay($last) => 'hour',
            $this->daysTo($first, $last) < self::MOST_DAYS => 'day',
            default => 'week',
        };
        $scope = [$online?->id, $selected?->kind === 'physical' ? $selected->id : null, $withOnline, $withBranches];
        $rows = $this->movements($first, $last->addDay(), ...$scope);
        if ($this->daysTo($first, $last) >= self::MOST_WEEKS * 7) {
            return ['step' => $step, ...$this->totals($rows), 'before' => null, 'change' => null, 'points' => [], ...($bySite ? ['sites' => $this->sites($step, $first, $first, [], [], $rows, [])] : [])];
        }
        [$rule, $firstBefore, $lastBefore] = $this->earlier($first, $last, $running);
        // The 31st has no day beside it in a month of 30, so that whole month stands.
        $until = $running && ($rule !== 'month' || $lastBefore->day === $last->day)
            ? $lastBefore->setTime($clock->hour, $clock->minute, $clock->second)
            : null;
        $recordedFrom = $this->firstSale($lastBefore->addDay(), ...$scope);
        $rowsBefore = $recordedFrom ? $this->movements($firstBefore, $until ?? $lastBefore->addDay(), ...$scope) : [];

        $keys = $this->keys($step, $first, $last, $running ? $clock : null);
        $keysBefore = $this->keys($step, $firstBefore, $lastBefore, $until);
        $hasBefore = $recordedFrom !== null;
        $keysBefore = $hasBefore ? $keysBefore : [];
        $points = $this->points($step, $first, $firstBefore, $keys, $keysBefore, $rows, $rowsBefore);
        [$start, $length] = $step === 'hour' ? $this->busyHours($points) : [0, null];

        return [
            'step' => $step,
            ...$this->totals($rows),
            'before' => $hasBefore ? [
                'rule' => $rule,
                'from' => $firstBefore->toDateString(),
                'to' => $lastBefore->toDateString(),
                'until' => $until?->utc()->toIso8601String(),
                // Sales began inside the earlier days, so they are not a whole period.
                'recorded_from' => $recordedFrom->isAfter($firstBefore->endOfDay()) ? $recordedFrom->toDateString() : null,
                ...$this->totals($rowsBefore),
            ] : null,
            'change' => $hasBefore ? $this->change($this->net($rows), $this->net($rowsBefore)) : null,
            'points' => array_slice($points, $start, $length),
            ...($bySite ? ['sites' => array_map(
                fn (array $site): array => [...$site, 'points' => array_slice($site['points'], $start, $length)],
                $this->sites($step, $first, $firstBefore, $keys, $keysBefore, $rows, $rowsBefore),
            )] : []),
        ];
    }

    /** @return array{string, CarbonImmutable, CarbonImmutable} the rule, and the first and last day of the earlier period */
    private function earlier(CarbonImmutable $first, CarbonImmutable $last, bool $running): array
    {
        if ($first->isSameDay($last)) {
            return ['weekday', $first->subWeek(), $last->subWeek()];
        }
        if ($first->day === 1 && $first->isSameMonth($last)) {
            $month = $first->subMonthNoOverflow();
            $whole = ! $running && $last->day === $last->daysInMonth;

            return ['month', $month, $month->setDay($whole ? $month->daysInMonth : min($last->day, $month->daysInMonth))];
        }
        $days = $this->daysTo($first, $last) + 1;

        return ['days', $first->subDays($days), $first->subDay()];
    }

    /**
     * @return list<array{at: CarbonImmutable, site: int, sale: bool, cents: int}>
     */
    private function movements(CarbonImmutable $start, CarbonImmutable $endExclusive, ?int $onlineId, ?int $branchId, bool $withOnline, bool $withBranches): array
    {
        $range = [$start->utc()->format('Y-m-d H:i:s'), $endExclusive->utc()->format('Y-m-d H:i:s')];
        $rows = [];
        $add = function (?string $at, ?int $site, bool $sale, int|float|string|null $amount) use (&$rows): void {
            $rows[] = ['at' => CarbonImmutable::parse((string) $at, 'UTC')->setTimezone(BusinessDay::timezone()), 'site' => (int) $site, 'sale' => $sale, 'cents' => $this->cents($amount)];
        };

        if ($withOnline) {
            foreach (Cart::query()->onlineSalesBetween($start->utc(), $endExclusive->utc())->toBase()
                ->selectRaw('COALESCE(placed_at, created_at) as sold_at, total_price_after_coupon as amount')->get() as $order) {
                $add($order->sold_at, $onlineId, true, $order->amount);
            }
        }
        if ($withBranches) {
            foreach (InStoreSale::query()->toBase()->where('confirmed_at', '>=', $range[0])->where('confirmed_at', '<', $range[1])
                ->when($branchId, fn ($sales) => $sales->where('store_id', $branchId))
                ->get(['confirmed_at', 'store_id', 'total']) as $sale) {
                $add($sale->confirmed_at, $sale->store_id, true, $sale->total);
            }
        }
        $refunds = array_keys(array_filter(['customer_return_refund' => $withOnline, 'pos_return_refund' => $withBranches]));
        foreach (TreasuryMovement::query()->toBase()->whereIn('movement_type', $refunds)
            ->where('posted_at', '>=', $range[0])->where('posted_at', '<', $range[1])
            ->when($branchId, fn ($movements) => $movements->where('store_id', $branchId))
            ->get(['posted_at', 'store_id', 'movement_type', 'signed_amount']) as $refund) {
            // The online store carries the refund of its order also when a branch handed the money over.
            $site = $refund->movement_type === 'pos_return_refund' ? $refund->store_id : $onlineId;
            $add($refund->posted_at, $site, false, abs((float) $refund->signed_amount));
        }

        return $rows;
    }

    private function firstSale(CarbonImmutable $before, ?int $onlineId, ?int $branchId, bool $withOnline, bool $withBranches): ?CarbonImmutable
    {
        $moments = array_filter([
            $withOnline ? Cart::query()->onlineSalesBetween(CarbonImmutable::createFromTimestampUTC(0), $before->utc())->toBase()
                ->selectRaw('MIN(COALESCE(placed_at, created_at)) as sold_at')->value('sold_at') : null,
            $withBranches ? InStoreSale::query()->where('confirmed_at', '<', $before->utc()->format('Y-m-d H:i:s'))
                ->when($branchId, fn ($sales) => $sales->where('store_id', $branchId))->toBase()->min('confirmed_at') : null,
        ]);

        return $moments === [] ? null : CarbonImmutable::parse(min($moments), 'UTC')->setTimezone(BusinessDay::timezone());
    }

    /** @return list<string> the hour, the day or the first day of the week that each point stands for */
    private function keys(string $step, CarbonImmutable $first, CarbonImmutable $last, ?CarbonImmutable $until): array
    {
        if ($step === 'hour') {
            return array_map(fn (int $hour): string => sprintf('%s %02d:00', $first->toDateString(), $hour), range(0, $until->hour ?? 23));
        }
        $keys = [];
        for ($day = $first; $day <= $last; $day = $day->addDays($step === 'week' ? 7 : 1)) {
            $keys[] = $day->toDateString();
        }

        return $keys;
    }

    /**
     * @param  list<array{at: CarbonImmutable, site: int, sale: bool, cents: int}>  $rows
     * @return array<int, list<array{at: CarbonImmutable, site: int, sale: bool, cents: int}>> the rows of each point
     */
    private function byPoint(string $step, CarbonImmutable $first, array $rows): array
    {
        $groups = [];
        foreach ($rows as $row) {
            $day = $this->daysTo($first, $row['at']->startOfDay());
            $groups[match ($step) {
                'hour' => $row['at']->hour,
                'week' => intdiv($day, 7),
                default => $day,
            }][] = $row;
        }

        return $groups;
    }

    /** @return list<array<string, mixed>> */
    private function points(string $step, CarbonImmutable $first, CarbonImmutable $firstBefore, array $keys, array $keysBefore, array $rows, array $rowsBefore): array
    {
        $now = $this->byPoint($step, $first, $rows);
        $then = $this->byPoint($step, $firstBefore, $rowsBefore);
        $points = [];
        // The month before can be a day longer: its last day stands alone, so the points still add up to both totals.
        for ($i = 0; $i < max(count($keys), count($keysBefore)); $i++) {
            $here = isset($keys[$i]);
            $there = isset($keysBefore[$i]);
            $before = $there ? $this->amounts($then[$i] ?? []) : null;
            $points[] = [
                'key' => $keys[$i] ?? null,
                ...($here ? $this->amounts($now[$i] ?? []) : ['sales_amount' => null, 'refunds_amount' => null, 'net_amount' => null, 'sales_count' => 0]),
                'before_key' => $keysBefore[$i] ?? null,
                'before_sales_amount' => $before['sales_amount'] ?? null,
                'before_net_amount' => $before['net_amount'] ?? null,
                'change' => $here && $there ? $this->change($this->net($now[$i] ?? []), $this->net($then[$i] ?? [])) : null,
            ];
        }

        return $points;
    }

    /**
     * One day shows the hours in which something was sold on either day, without the night around them.
     *
     * @return array{int, int} the first hour and how many
     */
    private function busyHours(array $points): array
    {
        $busy = array_keys(array_filter($points, fn (array $point): bool => $point['sales_count'] > 0
            || (float) $point['refunds_amount'] !== 0.0 || (float) $point['before_net_amount'] !== 0.0));

        return $busy === [] ? [0, 0] : [$busy[0], end($busy) - $busy[0] + 1];
    }

    /** @return list<array<string, mixed>> the sites by what they sold, the best first */
    private function sites(string $step, CarbonImmutable $first, CarbonImmutable $firstBefore, array $keys, array $keysBefore, array $rows, array $rowsBefore): array
    {
        $of = fn (array $all, int $id): array => array_values(array_filter($all, fn (array $row): bool => $row['site'] === $id));
        $moved = array_unique(array_column([...$rows, ...$rowsBefore], 'site'));
        $total = $this->net($rows);

        return Store::query()->whereIn('kind', ['physical', 'online'])->orderBy('id')->get()
            ->filter(fn (Store $store): bool => $store->isActive() || in_array($store->id, $moved, true))
            ->map(function (Store $store) use ($of, $rows, $rowsBefore, $total, $step, $first, $firstBefore, $keys, $keysBefore): array {
                $now = $of($rows, $store->id);
                $then = $of($rowsBefore, $store->id);
                $totals = $this->totals($now);

                return [
                    'store' => ApiPresenter::storeRef($store),
                    ...$totals,
                    'share_percent' => $total > 0 ? (int) round($this->net($now) / $total * 100) : null,
                    'before_net_amount' => $keysBefore === [] ? null : $this->money($this->net($then)),
                    'change' => $keysBefore === [] ? null : $this->change($this->net($now), $this->net($then)),
                    'points' => array_map(
                        fn (array $point): array => array_intersect_key($point, array_flip(['key', 'sales_amount', 'before_key', 'before_sales_amount'])),
                        $this->points($step, $first, $firstBefore, $keys, $keysBefore, $now, $then),
                    ),
                ];
            })
            ->sortByDesc(fn (array $site): int => $this->cents($site['net_amount']))->values()->all();
    }

    /** @return array{sales_amount: string, refunds_amount: string, net_amount: string, sales_count: int} */
    private function amounts(array $rows): array
    {
        $sales = array_column(array_filter($rows, fn (array $row): bool => $row['sale']), 'cents');
        $refunds = array_column(array_filter($rows, fn (array $row): bool => ! $row['sale']), 'cents');

        return [
            'sales_amount' => $this->money(array_sum($sales)),
            'refunds_amount' => $this->money(array_sum($refunds)),
            'net_amount' => $this->money(array_sum($sales) - array_sum($refunds)),
            'sales_count' => count($sales),
        ];
    }

    /** @return array<string, mixed> the amounts, what one sale is worth on average, and the refunds as a share of the sales */
    private function totals(array $rows): array
    {
        $amounts = $this->amounts($rows);
        $sold = $this->cents($amounts['sales_amount']);

        return [
            ...$amounts,
            'average_amount' => $amounts['sales_count'] > 0 ? $this->money((int) round($sold / $amounts['sales_count'])) : null,
            'refund_percent' => $sold > 0 ? round($this->cents($amounts['refunds_amount']) / $sold * 100, 1) : null,
        ];
    }

    private function daysTo(CarbonImmutable $first, CarbonImmutable $day): int
    {
        return (int) round($first->diffInDays($day));
    }

    private function net(array $rows): int
    {
        return array_sum(array_map(fn (array $row): int => $row['sale'] ? $row['cents'] : -$row['cents'], $rows));
    }

    /** @return array{amount: string, percent: int|null} a percentage only over an amount that has one */
    private function change(int $now, int $then): array
    {
        return ['amount' => $this->money($now - $then), 'percent' => $then > 0 ? (int) round(($now - $then) / $then * 100) : null];
    }

    private function cents(int|float|string|null $amount): int
    {
        return (int) round((float) $amount * 100);
    }

    private function money(int $cents): string
    {
        return number_format($cents / 100, 2, '.', '');
    }
}

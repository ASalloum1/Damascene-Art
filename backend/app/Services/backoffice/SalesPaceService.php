<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\TreasuryMovement;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;

/**
 * Today's net sales hour by hour, beside the same weekday last week (#404). A day that is still running is
 * compared with last week at the same clock time, never with its whole day, which would always read as a fall.
 *
 * Net means what the sales report calls it, so the home and the report it opens say one number: online orders that are
 * neither cancelled nor refused less the refunds of online orders, whichever store paid them, plus in-store sales less
 * their returns.
 */
class SalesPaceService
{
    private const NOT_SALES = ['cart', 'cancelled', 'refused'];

    /**
     * @param  list<int>  $branchIds
     * @return array<string, mixed>
     */
    public function compare(?int $onlineStoreId, array $branchIds, CarbonImmutable $asOf): array
    {
        $today = BusinessDay::containing($asOf);
        $lastWeek = BusinessDay::fromDate($today->start->subWeek()->toDateString());
        $clock = $asOf->setTimezone(BusinessDay::timezone());
        $sameTime = $lastWeek->start->setTime($clock->hour, $clock->minute, $clock->second);

        $now = $this->hours($this->movements($onlineStoreId, $branchIds, $today), $asOf);
        $then = $this->movements($onlineStoreId, $branchIds, $lastWeek);
        $thenHours = $this->hours($then, $lastWeek->endUtc());

        return [
            'today_amount' => $this->money(end($now)),
            /** @var list<string> */
            'today_hours' => array_map($this->money(...), array_slice($now, 0, $clock->hour + 1)),
            'last_week_date' => $lastWeek->date(),
            'last_week_same_time' => $this->money($this->until($then, $sameTime)),
            'last_week_amount' => $this->money(end($thenHours)),
            /** @var list<string> */
            'last_week_hours' => array_map($this->money(...), $thenHours),
        ];
    }

    /**
     * @param  list<int>  $branchIds
     * @return list<array{CarbonImmutable, int}> when, and by how many cents
     */
    private function movements(?int $onlineStoreId, array $branchIds, BusinessDay $day): array
    {
        $range = [$day->startUtc()->format('Y-m-d H:i:s'), $day->endUtc()->format('Y-m-d H:i:s')];
        $rows = [];

        if ($onlineStoreId !== null) {
            Cart::query()
                ->whereNotNull('status')
                ->whereNotIn('status', ApiPresenter::orderStatusAliases(self::NOT_SALES))
                ->whereRaw('COALESCE(placed_at, created_at) >= ? AND COALESCE(placed_at, created_at) < ?', $range)
                ->get(['id', 'placed_at', 'created_at', 'total_price_after_coupon'])
                ->each(function (Cart $order) use (&$rows): void {
                    $rows[] = [CarbonImmutable::parse($order->placed_at ?? $order->created_at), $this->cents($order->total_price_after_coupon)];
                });
        }
        if ($branchIds !== []) {
            InStoreSale::query()
                ->whereIn('store_id', $branchIds)
                ->where('confirmed_at', '>=', $range[0])->where('confirmed_at', '<', $range[1])
                ->get(['id', 'confirmed_at', 'total'])
                ->each(function (InStoreSale $sale) use (&$rows): void {
                    $rows[] = [CarbonImmutable::parse($sale->confirmed_at), $this->cents($sale->total)];
                });
        }

        TreasuryMovement::query()
            ->where('signed_amount', '<', 0)
            ->where('posted_at', '>=', $range[0])->where('posted_at', '<', $range[1])
            ->where(fn ($query) => $query
                ->where(fn ($branch) => $branch->whereIn('store_id', $branchIds)->where('movement_type', 'pos_return_refund'))
                ->when($onlineStoreId !== null, fn ($online) => $online->orWhere('movement_type', 'customer_return_refund')))
            ->get(['id', 'posted_at', 'signed_amount'])
            ->each(function (TreasuryMovement $refund) use (&$rows): void {
                $rows[] = [CarbonImmutable::parse($refund->posted_at), $this->cents($refund->signed_amount)];
            });

        return $rows;
    }

    /**
     * The running total at the end of each of the day's 24 hours, counting what had happened by `$until`.
     *
     * @param  list<array{CarbonImmutable, int}>  $rows
     * @return non-empty-list<int>
     */
    private function hours(array $rows, CarbonImmutable $until): array
    {
        $hours = array_fill(0, 24, 0);
        foreach ($rows as [$moment, $cents]) {
            if ($moment <= $until) {
                $hours[$moment->setTimezone(BusinessDay::timezone())->hour] += $cents;
            }
        }
        for ($hour = 1; $hour < 24; $hour++) {
            $hours[$hour] += $hours[$hour - 1];
        }

        return $hours;
    }

    /** @param  list<array{CarbonImmutable, int}>  $rows */
    private function until(array $rows, CarbonImmutable $moment): int
    {
        return array_sum(array_map(fn (array $row): int => $row[0] <= $moment ? $row[1] : 0, $rows));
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

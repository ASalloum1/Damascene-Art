<?php

namespace Database\Seeders\Demo;

use App\Models\TreasuryMovement;
use App\Services\treasury\FinancialReportService;
use Closure;

/** What is out of the ordinary in the treasury: movements the admin takes back, and the day a branch hands over all its cash. */
final readonly class TreasuryEvents
{
    /** @var array<string, mixed> */
    private array $words;

    public function __construct(private ShopFloor $floor, private Management $management)
    {
        $this->words = require database_path('demo/treasury.php');
    }

    public function plan(): void
    {
        foreach ($this->words['taken_back'] as $number => $mistake) {
            $key = "demo-mistake-{$number}";
            $this->inOffice($mistake['days_ago'], 0.42, function () use ($mistake, $key): void {
                $wrong = $this->mistake($mistake['what'], $mistake['place'] ?? null, $key);
                if ($wrong !== null) {
                    $this->floor->timeline->at(now()->toImmutable()->addMinutes(25), fn () => $this->takeBack($wrong, $mistake, $key));
                }
            });
        }
        $emptied = $this->words['emptied'];
        $branch = $this->floor->branches()[0];
        $this->floor->atPlace($branch, $emptied['days_ago'], 1, fn () => $this->empty($branch, $emptied));
    }

    /** The movement that should not have been made, or null when the drawer had nothing to take out. */
    private function mistake(string $what, ?string $place, string $key): ?TreasuryMovement
    {
        if ($what === 'settlement') {
            // Made by CashCounts, on the morning after the branch counted.
            return TreasuryMovement::query()->where('store_id', $this->floor->place($place)->id)->where('movement_type', 'treasury_variance_adjustment')->latest('id')->first();
        }
        if ($what === 'withdrawal') {
            $cents = intdiv($this->floor->cash($place), 2 * 50_00) * 50_00;
            if ($cents <= 0) {
                return null;
            }
            $this->management->withdraw($place, $cents, $key);
        }
        match ($what) {
            'withdrawal' => null,
            'funding' => $this->management->fund($place, 100_00, 'مصاريف التغليف والشحن لهذا الشهر.', $key),
            'spending' => $this->management->spend('general_admin', 180_00, 'محاسب ورسوم.', $key),
            'deposit' => $this->management->deposit(10_000_00, 'إيداع من صاحب المتجر قبل موسم الشتاء.', $key),
        };

        return TreasuryMovement::query()->latest('id')->firstOrFail();
    }

    /** @param array<string, mixed> $mistake */
    private function takeBack(TreasuryMovement $movement, array $mistake, string $key): void
    {
        $place = $mistake['place'] ?? null;
        app(FinancialReportService::class)->reverseTreasuryMovement($this->floor->admin(), [
            'movement_id' => $movement->id, 'reason' => $mistake['reason'], 'idempotency_key' => "{$key}-back",
            ...($place === null ? [] : ['store_expected_balance' => Money::text($this->floor->cash($place))]),
            ...($mistake['what'] === 'settlement' ? [] : ['management_expected_balance' => Money::text($this->management->balance())]),
        ]);
        if ($mistake['what'] === 'deposit') {
            $this->management->deposit(1_000_00, 'إيداع من صاحب المتجر قبل موسم الشتاء.', "{$key}-again");
        }
    }

    /** @param array<string, mixed> $words */
    private function empty(string $branch, array $words): void
    {
        $cash = $this->floor->cash($branch);
        if ($cash <= 0) {
            return;
        }
        $reports = app(FinancialReportService::class);
        $count = $reports->recordCount($this->floor->keeperOf($branch), Money::text($cash), Money::text($cash))['count'];
        $reports->withdraw($this->floor->admin(), [
            'store_id' => $this->floor->place($branch)->id, 'mode' => 'full', 'cash_count_id' => $count['id'], 'note' => $words['note'], 'expected_balance' => Money::text($cash), 'idempotency_key' => 'demo-emptied',
        ]);
        $this->floor->timeline->at($this->floor->nextTime($branch, now()->toImmutable(), 0), fn () => $this->management->fund($branch, Management::FLOAT, $words['float'], 'demo-new-float'));
    }

    private function inOffice(int $daysAgo, float $share, Closure $event): void
    {
        $this->floor->atPlace(ShopFloor::WAREHOUSE, $daysAgo, $share, $event);
    }
}

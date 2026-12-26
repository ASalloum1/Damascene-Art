<?php

namespace Database\Seeders\Demo;

use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Services\treasury\FinancialReportService;

/** What the owner does with the money: opens with a capital, collects from the places every week and pays the salaries. */
final readonly class Management
{
    private const CAPITAL = 12_000_00;

    /** What a place starts with, and what stays in its drawer after a collection. */
    private const FLOAT = 400_00;

    private const LEAST_COLLECTION = 300_00;

    private const SALARIES = 2_350_00;

    private const OWNER_DRAW = 2_500_00;

    public function __construct(private ShopFloor $floor) {}

    public function open(): void
    {
        $this->reports()->depositManagementTreasury($this->floor->admin(), [
            'amount' => Money::text(self::CAPITAL), 'expected_balance' => '0.00', 'note' => 'رأس مال افتتاح الموسم.', 'idempotency_key' => 'demo-capital',
        ]);
        foreach ([...$this->floor->branches(), ShopFloor::ONLINE] as $place) {
            $this->fund($this->floor->place($place), self::FLOAT, 'رصيد افتتاحي للصندوق.', "demo-float-{$place}");
        }
    }

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach ($calendar->days() as $day) {
            if ($day->dayOfWeek === 0 && $day->greaterThan($calendar->firstDay)) {
                foreach ($this->floor->branches() as $number => $branch) {
                    $this->floor->timeline->at($calendar->during($day, 0.5 + $number / 20), fn () => $this->collect($this->floor->place($branch), "demo-collect-{$branch}-{$day->toDateString()}"));
                }
            }
        }
        $spending = (require database_path('demo/papers.php'))['management_spending'];
        foreach ($calendar->months() as $month) {
            $dice = new Dice("management {$month->format('Y-m')}");
            if ($month->greaterThan($calendar->firstDay)) {
                $this->floor->timeline->at($calendar->during($month->addDay(), 0.8), fn () => $this->spend('salaries', self::SALARIES, 'رواتب الشهر الماضي.', $dice->uuid()));
            }
            $this->floor->timeline->at($calendar->during($month->addDays(14), 0.8), fn () => $this->spend('owner_draw', self::OWNER_DRAW, null, $dice->uuid()));
            foreach ($spending as $number => [$category, $note, $least, $most]) {
                $this->floor->timeline->at($calendar->during($month->addDays(4 + 6 * $number), 0.7), fn () => $this->spend($category, $dice->between($least, $most) * 100, $note, $dice->uuid()));
            }
        }
    }

    public function fund(Store $place, int $cents, string $note, string $key): void
    {
        $this->reports()->fundStoreTreasury($this->floor->admin(), [
            'store_id' => $place->id, 'amount' => Money::text($cents), 'note' => $note, 'idempotency_key' => $key,
            'management_expected_balance' => Money::text($this->balance()), 'store_expected_balance' => Money::text($this->reports()->balanceCentsForStore($place->id)),
        ]);
    }

    private function collect(Store $place, string $key): void
    {
        $balance = $this->reports()->balanceCentsForStore($place->id);
        // Whole tens are handed over, and the small change stays.
        $amount = intdiv($balance - self::FLOAT, 10_00) * 10_00;
        if ($amount >= self::LEAST_COLLECTION) {
            $this->reports()->withdraw($this->floor->admin(), [
                'store_id' => $place->id, 'mode' => 'partial', 'amount' => Money::text($amount), 'expected_balance' => Money::text($balance), 'idempotency_key' => $key,
            ]);
        }
    }

    private function spend(string $category, int $cents, ?string $note, string $key): void
    {
        $balance = $this->balance();
        if ($balance >= $cents) {
            $this->reports()->spendManagementTreasury($this->floor->admin(), [
                'amount' => Money::text($cents), 'category' => $category, 'expected_balance' => Money::text($balance), 'note' => $note, 'idempotency_key' => $key,
            ]);
        }
    }

    private function balance(): int
    {
        return (int) round(TreasuryMovement::query()->whereNotNull('management_treasury_id')->sum('signed_amount') * 100);
    }

    private function reports(): FinancialReportService
    {
        return app(FinancialReportService::class);
    }
}

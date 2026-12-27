<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\ManagementTreasuryDeposit;
use App\Models\TreasuryMovement;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\treasury\FinancialReportService;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Str;

/**
 * What the owner does with the money: opens with a capital, collects from the branches every week and
 * from the courier twice a month, pays the salaries, the rent and the workshops, takes a share of what
 * is left, and adds money when it is short.
 */
final readonly class Management
{
    private const CAPITAL = 9_000_00;

    /** What a place starts with, and what stays in its drawer after a collection. */
    public const FLOAT = 400_00;

    private const LEAST_COLLECTION = 300_00;

    /** Customers pay the courier, so the online store lives on what the admin sends it. */
    public const ONLINE_EXPENSES = 100_00;

    public const ONLINE_EXPENSES_NOTE = 'مصاريف التغليف والشحن لهذا الشهر.';

    /** The owner takes a share of what the management has over this, in the middle of each month. */
    private const RESERVE = 3_000_00;

    private const LEAST_OWNER_DRAW = 500_00;

    private const MORE_CAPITAL = 'زيادة رأس المال لتغطية المصاريف والمشتريات.';

    /** The courier brings what the customers paid, and the workshops get their money, on these days of a month. */
    private const PAYING_DAYS = [10, 24];

    /** Money the owner adds comes in whole thousands. */
    private const DEPOSIT_STEP = 1_000_00;

    /** @var array<string, mixed> */
    private array $papers;

    public function __construct(private ShopFloor $floor, private StockRooms $stockRooms)
    {
        $this->papers = require database_path('demo/papers.php');
    }

    public function open(): void
    {
        $this->deposit(self::CAPITAL, 'رأس مال افتتاح الموسم.', 'demo-capital');
        foreach ([...$this->floor->branches(), ShopFloor::ONLINE] as $place) {
            $this->fund($place, self::FLOAT, 'رصيد افتتاحي للصندوق.', "demo-float-{$place}");
        }
    }

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach ($calendar->days() as $day) {
            if ($day->dayOfWeek === CarbonImmutable::SUNDAY && $day->greaterThan($calendar->firstDay)) {
                foreach ($this->floor->branches() as $number => $branch) {
                    // The branch that rests on Sunday hands over its cash on Monday.
                    $this->floor->at(ShopFloor::WAREHOUSE, $this->floor->workingDay($branch, $day), 0.5 + $number / 20, fn () => $this->collect($branch, "demo-collect-{$branch}-{$day->toDateString()}"));
                }
            }
        }
        foreach ($calendar->months() as $index => $month) {
            $dice = new Dice("management {$month->format('Y-m')}");
            $at = fn (int $day, float $share, Closure $event) => $this->floor->at(ShopFloor::WAREHOUSE, $this->officeDay($month, $day), $share, $event);
            if ($index > 0) {
                // The staff grew with the shop.
                $salaries = $this->papers['salaries'][$index - 1] * 100;
                $at(2, 0.8, fn () => $this->spend('salaries', $salaries, 'رواتب الشهر الماضي.', $dice->uuid()));
            }
            $at(3, 0.3, fn () => $this->fund(ShopFloor::ONLINE, self::ONLINE_EXPENSES, self::ONLINE_EXPENSES_NOTE, "demo-online-{$month->format('Y-m')}"));
            foreach ($this->papers['online_expenses'] as $number => $expense) {
                $at(6 + 7 * $number, 0.6, fn () => $this->payOnline($expense, $dice));
            }
            foreach ($this->papers['management_spending'] as $number => [$category, $note, $least, $most]) {
                $at(5 + 6 * $number, 0.7, fn () => $this->spend($category, $dice->between($least, $most) * 100, $note, $dice->uuid()));
            }
            foreach (self::PAYING_DAYS as $day) {
                $at($day, 0.4, fn () => $this->collectFromCourier($month, $day));
                $at($day, 0.75, fn () => $this->payWorkshops($dice));
            }
            $at(15, 0.8, fn () => $this->payOwner($dice));
        }
    }

    public function deposit(int $cents, string $note, string $key): void
    {
        $this->reports()->depositManagementTreasury($this->floor->admin(), [
            'amount' => Money::text($cents), 'expected_balance' => Money::text($this->balance()), 'note' => $note, 'idempotency_key' => $key,
        ]);
    }

    public function fund(string $place, int $cents, string $note, string $key): void
    {
        $this->addWhatIsMissing($cents, $key);
        $this->reports()->fundStoreTreasury($this->floor->admin(), [
            'store_id' => $this->floor->place($place)->id, 'amount' => Money::text($cents), 'note' => $note, 'idempotency_key' => $key,
            'management_expected_balance' => Money::text($this->balance()), 'store_expected_balance' => Money::text($this->floor->cash($place)),
        ]);
    }

    /** A drawer that cannot pay this gets the money from the management first. */
    public function cover(string $place, int $cents, string $why): void
    {
        $lacking = $cents - $this->floor->cash($place);
        if ($lacking > 0) {
            $this->fund($place, (int) ceil($lacking / 50_00) * 50_00, $why, (string) Str::uuid());
        }
    }

    public function withdraw(string $place, int $cents, string $key): void
    {
        $this->reports()->withdraw($this->floor->admin(), [
            'store_id' => $this->floor->place($place)->id, 'mode' => 'partial', 'amount' => Money::text($cents), 'expected_balance' => Money::text($this->floor->cash($place)), 'idempotency_key' => $key,
        ]);
    }

    public function spend(string $category, int $cents, ?string $note, string $key): void
    {
        $this->addWhatIsMissing($cents, $key);
        $this->reports()->spendManagementTreasury($this->floor->admin(), [
            'amount' => Money::text($cents), 'category' => $category, 'expected_balance' => Money::text($this->balance()), 'note' => $note, 'idempotency_key' => $key,
        ]);
    }

    public function balance(): int
    {
        return (int) round(TreasuryMovement::query()->whereNotNull('management_treasury_id')->sum('signed_amount') * 100);
    }

    private function collect(string $branch, string $key): void
    {
        // Whole tens are handed over, and the small change stays.
        $amount = intdiv($this->floor->cash($branch) - self::FLOAT, 10_00) * 10_00;
        if ($amount >= self::LEAST_COLLECTION) {
            $this->withdraw($branch, $amount, $key);
        }
    }

    /** What the customers paid at the door since the courier came last. */
    private function collectFromCourier(CarbonImmutable $month, int $day): void
    {
        $before = $day === self::PAYING_DAYS[0] ? $this->officeDay($month->subMonth(), self::PAYING_DAYS[1]) : $this->officeDay($month, self::PAYING_DAYS[0]);
        $paid = (int) round(Cart::query()->where('completed_at', '>=', $this->floor->moment(ShopFloor::WAREHOUSE, $before, 0.4)->utc())->where('completed_at', '<', now())->sum('total_price_after_coupon') * 100);
        if ($paid > 0) {
            $this->deposit($paid, 'ما سلّمه مكتب الشحن من ثمن الطلبات الإلكترونية.', "demo-courier-{$month->format('Y-m')}-{$day}");
        }
    }

    /** This day of the month, or the first one after it that the office is open. */
    private function officeDay(CarbonImmutable $month, int $day): CarbonImmutable
    {
        return $this->floor->workingDay(ShopFloor::WAREHOUSE, $month->addDays($day - 1));
    }

    private function payWorkshops(Dice $dice): void
    {
        $owed = intdiv($this->stockRooms->owedToWorkshops, 10_00) * 10_00;
        if ($owed > 0) {
            $this->spend('other', $owed, 'دفعة للورش عن بضاعة المستودع.', $dice->uuid());
            $this->stockRooms->workshopsPaid();
        }
    }

    private function payOwner(Dice $dice): void
    {
        if (ManagementTreasuryDeposit::query()->where('note', self::MORE_CAPITAL)->where('posted_at', '>=', now()->subDays(40))->exists()) {
            // The shop needed the owner's money a short time ago.
            return;
        }
        $left = max(0, $this->balance() - self::RESERVE - $this->stockRooms->owedToWorkshops);
        // Half of it, in whole hundreds.
        $share = intdiv($left, 200_00) * 100_00;
        if ($share >= self::LEAST_OWNER_DRAW) {
            $this->spend('owner_draw', $share, null, $dice->uuid());
        }
    }

    private function addWhatIsMissing(int $cents, string $key): void
    {
        $lacking = $cents - $this->balance();
        if ($lacking > 0) {
            $this->deposit((int) ceil($lacking / self::DEPOSIT_STEP) * self::DEPOSIT_STEP, self::MORE_CAPITAL, "{$key}-deposit");
        }
    }

    /** @param array{string, string, int, int} $expense */
    private function payOnline(array $expense, Dice $dice): void
    {
        [$category, $description, $least, $most] = $expense;
        $amount = $dice->between($least, $most);
        $this->cover(ShopFloor::ONLINE, $amount * 100, 'لمصاريف المتجر الإلكتروني.');
        app(ExpensesVendorsService::class)->createExpense($this->floor->place(ShopFloor::ONLINE), $this->floor->onlineManager(), [
            'request_key' => $dice->uuid(), 'category' => $category, 'description' => $description, 'amount' => (string) $amount,
        ]);
    }

    private function reports(): FinancialReportService
    {
        return app(FinancialReportService::class);
    }
}

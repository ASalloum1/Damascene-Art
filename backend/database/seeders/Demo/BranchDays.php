<?php

namespace Database\Seeders\Demo;

use App\Services\backoffice\ExpensesVendorsService;
use App\Services\backoffice\PointOfSaleService;
use App\Services\treasury\FinancialReportService;
use Carbon\CarbonImmutable;

/** The working days of the branches: in-store sales, small expenses, the workshops' invoices and the cash count. */
final class BranchDays
{
    /** The last pieces of a product that ends are sold over this many days, one more on every second day. */
    private const LAST_PIECES_DAYS = 21;

    /** A branch keeps this much for change, in cents, whatever it pays. */
    private const CHANGE = 100_00;

    /** @var array<string, mixed> */
    private readonly array $papers;

    public function __construct(private readonly ShopFloor $floor, private readonly StockRooms $stockRooms, private readonly Returns $returns)
    {
        $this->papers = require database_path('demo/papers.php');
    }

    public function plan(): void
    {
        foreach ($this->floor->branches() as $branch) {
            $this->planSales($branch);
            $this->planPapers($branch);
            $this->planCounts($branch);
        }
    }

    /** Sales of the running month that come after today are planned too and never happen. */
    private function planSales(string $branch): void
    {
        $calendar = $this->floor->calendar;
        foreach ($calendar->months() as $index => $month) {
            $moments = $calendar->spread($this->floor->plan->months[$branch][$index], $month, $this->floor->plan->branches[$branch]['pace'], $this->floor->hoursOf($branch), new Dice("sales {$branch} {$month->format('Y-m')}"));
            foreach ($moments as $sale => $moment) {
                $this->floor->timeline->at($moment, fn () => $this->sell($branch, new Dice("sale {$branch} {$month->format('Y-m')} {$sale}")));
            }
        }
        // A quiet branch may not have had enough customers for its last pieces, and one can come back in
        // the last days, so yesterday and today somebody comes for what is still over.
        foreach (array_keys(array_filter($this->floor->plan->products, fn (array $entry): bool => $entry['ends'] !== null)) as $product) {
            foreach ([1, 0] as $daysAgo) {
                $dice = new Dice("last {$product} {$branch} {$daysAgo}");
                $this->floor->atPlace($branch, $daysAgo, 0.75 + $dice->share() * 0.2, function () use ($branch, $product, $dice): void {
                    $pieces = $this->lastPieces($branch)[$product] ?? 0;
                    if ($pieces > 0) {
                        $this->confirm($branch, $dice, [$product => $pieces]);
                    }
                });
            }
        }
    }

    private function sell(string $branch, Dice $dice): void
    {
        // The last pieces of a product go in the branch's usual sales, and nobody brings one back.
        if ($last = $this->lastPieces($branch)) {
            $product = $dice->pick(array_keys($last));
            $this->confirm($branch, $dice, [$product => min(2, $last[$product])]);

            return;
        }
        $stock = array_filter($this->floor->stock($branch), fn (string $product): bool => ! $this->stockRooms->isEnding($product, now()->toImmutable()), ARRAY_FILTER_USE_KEY);
        $quantities = $this->floor->plan->basket($branch, $stock, $dice);
        if ($quantities === []) {
            return;
        }
        $terms = match (true) {
            $dice->happens(6) => ['coupon_code' => Coupons::BRANCH],
            // A regular customer talks the price down to the next round figure.
            $dice->happens(7) => ['final_total' => (string) (intdiv((int) ($this->priceOf($quantities) * 0.95), 5) * 5)],
            default => [],
        };
        $sale = $this->confirm($branch, $dice, $quantities, $terms);
        if ($dice->happens(5)) {
            $outcome = $dice->pick(['sellable', 'sellable', 'sellable', 'damaged', 'rejected']);
            $back = $this->floor->nextTime($branch, CarbonImmutable::now()->addDay(), $dice->share());
            $this->floor->timeline->at($back, fn () => $this->returns->takeBackSale($branch, $sale, $outcome));
        }
    }

    /** @return array<string, int> of each product that ends, the pieces the branch has over what it may still have on this day */
    private function lastPieces(string $branch): array
    {
        $calendar = $this->floor->calendar;
        $daysAgo = (int) round(CarbonImmutable::now($calendar->now->timezone)->startOfDay()->diffInDays($calendar->today));
        if ($daysAgo > self::LAST_PIECES_DAYS) {
            return [];
        }
        $over = [];
        foreach ($this->floor->stock($branch) as $product => $pieces) {
            $ends = $this->floor->plan->products[$product]['ends'];
            if ($ends !== null) {
                $over[$product] = $pieces - $ends - ($daysAgo <= 2 ? 0 : intdiv($daysAgo, 2));
            }
        }

        return array_filter($over, fn (int $pieces): bool => $pieces > 0);
    }

    /**
     * @param  array<string, int>  $quantities
     * @param  array<string, string>  $terms
     */
    private function confirm(string $branch, Dice $dice, array $quantities, array $terms = []): int
    {
        $items = [];
        foreach ($quantities as $product => $quantity) {
            $items[] = ['product_id' => $this->floor->productId($product), 'quantity' => $quantity];
        }

        return app(PointOfSaleService::class)->confirmSale($this->floor->place($branch), $this->floor->keeperOf($branch), [
            'confirmation_key' => $dice->uuid(), 'items' => $items, ...$terms,
        ])['id'];
    }

    /** @param array<string, int> $quantities */
    private function priceOf(array $quantities): int
    {
        $total = 0;
        foreach ($quantities as $product => $quantity) {
            $total += $this->floor->plan->products[$product]['price'] * $quantity;
        }

        return $total;
    }

    private function planPapers(string $branch): void
    {
        $calendar = $this->floor->calendar;
        $hours = $this->floor->hoursOf($branch);
        foreach ($calendar->months() as $month) {
            $dice = new Dice("papers {$branch} {$month->format('Y-m')}");
            $expenses = $this->papers['branch_expenses'];
            foreach (range(1, 6) as $number) {
                // Nobody pays the internet twice in a month.
                $choice = $dice->pick(array_keys($expenses));
                $expense = $expenses[$choice];
                unset($expenses[$choice]);
                $day = $this->floor->workingDay($branch, $month->addDays($dice->between(2, 27)));
                $this->floor->timeline->at($calendar->during($day, $dice->share(), $hours), fn () => $this->pay($branch, $expense, new Dice("expense {$branch} {$month->format('Y-m')} {$number}")));
            }
            foreach ($dice->happens(50) ? [6, 18] : [11] as $dayOfMonth) {
                $workshop = $dice->pick($this->papers['workshops']);
                $day = $this->floor->workingDay($branch, $month->addDays($dayOfMonth + $dice->between(0, 4)));
                $this->floor->timeline->at($calendar->during($day, 0.3, $hours), fn () => $this->receiveInvoice($branch, $workshop, $day, new Dice("invoice {$branch} {$day->toDateString()}")));
            }
        }
    }

    /** @param array{string, string, int, int} $expense */
    private function pay(string $branch, array $expense, Dice $dice): void
    {
        [$category, $description, $least, $most] = $expense;
        $amount = $dice->between($least, $most);
        if ($this->cash($branch) - $amount * 100 >= self::CHANGE) {
            app(ExpensesVendorsService::class)->createExpense($this->floor->place($branch), $this->floor->keeperOf($branch), [
                'request_key' => $dice->uuid(), 'category' => $category, 'description' => $description, 'amount' => (string) $amount,
            ]);
        }
    }

    /** @param array{string, string, int, int} $workshop */
    private function receiveInvoice(string $branch, array $workshop, CarbonImmutable $day, Dice $dice): void
    {
        [$name, $received, $least, $most] = $workshop;
        $total = intdiv($dice->between($least, $most), 5) * 5;
        $papers = app(ExpensesVendorsService::class);
        $invoice = $papers->createVendorInvoice($this->floor->place($branch), $this->floor->keeperOf($branch), [
            'request_key' => $dice->uuid(), 'vendor_name' => $name, 'total_amount' => (string) $total, 'received_note' => $received,
        ])['invoice']['id'];
        $later = fn (int $days, float $share): CarbonImmutable => $this->floor->calendar->during($this->floor->workingDay($branch, $day->addDays($days)), $share, $this->floor->hoursOf($branch));

        if ($dice->happens(30)) {
            $discount = intdiv($total, 20);
            $total -= $discount;
            $reason = $dice->pick($this->papers['invoice_discounts']);
            $this->floor->timeline->at($later(0, 0.5), fn () => $papers->createVendorDiscount($this->floor->place($branch), $invoice, $this->floor->keeperOf($branch), [
                'request_key' => $dice->uuid(), 'amount' => (string) $discount, 'reason' => $reason,
            ]));
        }
        if ($dice->happens(40)) {
            $note = $dice->pick($this->papers['invoice_notes']);
            $this->floor->timeline->at($later(1, 0.4), fn () => $papers->createVendorNote($this->floor->place($branch), $invoice, $this->floor->keeperOf($branch), ['request_key' => $dice->uuid(), 'body' => $note]));
        }
        $first = $dice->happens(35) ? $total : intdiv($total, 10) * 5;
        $parts = array_filter([[2, $first], [$dice->between(12, 24), $total - $first]], fn (array $part): bool => $part[1] > 0);
        $this->payInvoice($branch, $invoice, $day, $parts, $dice);
    }

    /**
     * Pays the first part when its day comes, or a few days later when the drawer is short, and then
     * the rest. The invoice is closed with its last payment.
     *
     * @param  non-empty-list<array{int, int}>  $parts  days after the goods came, and dollars
     */
    private function payInvoice(string $branch, int $invoice, CarbonImmutable $received, array $parts, Dice $dice): void
    {
        [$days, $amount] = $parts[0];
        $day = $this->floor->workingDay($branch, $received->addDays($days));
        $this->floor->timeline->at($this->floor->calendar->during($day, 0.7, $this->floor->hoursOf($branch)), function () use ($branch, $invoice, $received, $parts, $dice, $days, $amount): void {
            $rest = array_slice($parts, 1);
            if ($this->cash($branch) - $amount * 100 < self::CHANGE) {
                $this->payInvoice($branch, $invoice, $received, [[$days + 4, $amount], ...$rest], $dice);

                return;
            }
            $papers = app(ExpensesVendorsService::class);
            $papers->createVendorPayment($this->floor->place($branch), $invoice, $this->floor->keeperOf($branch), ['request_key' => $dice->uuid(), 'amount' => (string) $amount]);
            if ($rest === []) {
                $papers->updateInvoiceStatus($this->floor->place($branch), $invoice, $this->floor->keeperOf($branch), ['status' => 'closed']);
            } else {
                $this->payInvoice($branch, $invoice, $received, $rest, $dice);
            }
        });
    }

    /**
     * Each branch counts its cash once a week, the last time at the end of its last working day: a sale
     * after a count changes the balance, and the admin's page asks about every such change. One count a
     * month ago was a little short and the admin settled it; the last one of the first branch is short
     * too, and nobody has settled it yet.
     */
    private function planCounts(string $branch): void
    {
        $calendar = $this->floor->calendar;
        $isFirst = $branch === $this->floor->branches()[0];
        foreach (range(0, count($calendar->days()) - 1, 7) as $daysAgo) {
            $day = $this->floor->workingDayBefore($branch, $calendar->daysAgo($daysAgo));
            $short = match (true) {
                $isFirst && $daysAgo === 0 => 12_00,
                $isFirst && $daysAgo === 28 => 7_50,
                default => 0,
            };
            if ($day->greaterThanOrEqualTo($calendar->firstDay)) {
                $this->floor->timeline->at($calendar->during($day, 1, $this->floor->hoursOf($branch)), fn () => $this->count($branch, $short, settle: $daysAgo === 28));
            }
        }
    }

    private function count(string $branch, int $shortCents, bool $settle): void
    {
        $expected = $this->cash($branch);
        if ($expected <= $shortCents) {
            return;
        }
        $reports = app(FinancialReportService::class);
        $count = $reports->recordCount($this->floor->keeperOf($branch), Money::text($expected - $shortCents), Money::text($expected))['count'];
        if ($shortCents > 0 && $settle) {
            $reports->adjustTreasuryVariance($this->floor->admin(), [
                'count_id' => $count['id'], 'expected_balance' => Money::text($expected),
                'reason' => 'خطأ في إعادة الباقي لعميل، راجعناه مع الموظف.', 'idempotency_key' => "demo-variance-{$count['id']}",
            ]);
        }
    }

    private function cash(string $branch): int
    {
        return app(FinancialReportService::class)->balanceCentsForStore($this->floor->place($branch)->id);
    }
}

<?php

namespace Database\Seeders\Demo;

use App\Models\StoreExpense;
use App\Services\backoffice\ExpensesVendorsService;
use App\Services\backoffice\ProductRequestService;
use Carbon\CarbonImmutable;
use Closure;

/** What the branches and the online store buy: small expenses, and the invoices of workshops and shops, with the mistakes the admin puts right. */
final readonly class BranchPapers
{
    /** A branch keeps this much for change, in cents, whatever it pays. */
    private const CHANGE = 100_00;

    /** A branch that sells this many times in a month buys from a workshop once more. */
    private const SALES_PER_PURCHASE = 22;

    /** @var array<string, mixed> */
    private array $papers;

    public function __construct(private ShopFloor $floor, private Management $management)
    {
        $this->papers = require database_path('demo/papers.php');
    }

    public function plan(): void
    {
        foreach ($this->floor->branches() as $number => $branch) {
            foreach ($this->floor->calendar->months() as $index => $month) {
                $dice = new Dice("papers {$branch} {$month->format('Y-m')}");
                $this->planExpenses($branch, $month, $dice);
                $this->planInvoices($branch, $index, $month, $dice);
            }
        }
        foreach ($this->floor->calendar->months() as $index => $month) {
            $dice = new Dice("papers online {$month->format('Y-m')}");
            $day = $this->floor->workingDay(ShopFloor::ONLINE, $month->addDays($dice->between(6, 24)));
            // The online store buys what it packs with every other month.
            if ($index % 2 === 0) {
                $this->floor->at(ShopFloor::ONLINE, $day, 0.3, fn () => $this->buyFrom($this->turnOf('online_vendors', intdiv($index, 2)), ShopFloor::ONLINE, $day, $dice));
            }
        }
    }

    private function planExpenses(string $branch, CarbonImmutable $month, Dice $dice): void
    {
        $expenses = $this->papers['branch_expenses'];
        foreach (range(1, $dice->between(6, 8)) as $number) {
            // Nobody pays the internet twice in a month.
            $choice = $dice->pick(array_keys($expenses));
            $expense = $expenses[$choice];
            unset($expenses[$choice]);
            $day = $this->floor->workingDay($branch, $month->addDays($dice->between(2, 27)));
            $this->at($branch, $day, $dice->share() * 0.95, fn () => $this->pay($branch, $expense, new Dice("expense {$branch} {$month->format('Y-m')} {$number}")));
        }
    }

    /** @param array{string, string, int, int} $expense */
    private function pay(string $branch, array $expense, Dice $dice): void
    {
        [$category, $description, $least, $most] = $expense;
        $amount = $dice->between($least, $most);
        $this->management->cover($branch, 2 * $amount * 100 + self::CHANGE, 'لمصاريف الفرع.');
        $mistake = match (true) {
            $dice->happens(3) && $this->floor->cash($branch) > $amount * 10_00 => 'wrong',
            $dice->happens(3) => 'twice',
            default => null,
        };
        $papers = app(ExpensesVendorsService::class);
        $write = fn (int $amount): int => $papers->createExpense($this->floor->place($branch), $this->floor->keeperOf($branch), [
            'request_key' => $dice->uuid(), 'category' => $category, 'description' => $description, 'amount' => (string) $amount,
        ])['expense']['id'];
        $expense = $write($mistake === 'wrong' ? $amount * 10 : $amount);
        if ($mistake === null) {
            return;
        }
        if ($mistake === 'twice') {
            $this->floor->timeline->at(CarbonImmutable::now()->addMinutes(4), fn () => $write($amount));
        }
        $this->floor->timeline->at($this->floor->nextTime(ShopFloor::WAREHOUSE, CarbonImmutable::now()->addHours(2), 0.3), fn () => $papers->correctExpense(StoreExpense::query()->findOrFail($expense), $this->floor->admin(), [
            'amount' => (string) ($mistake === 'twice' ? 0 : $amount), 'description' => $description, 'category' => $category, 'reason' => $this->papers['expense_corrections'][$mistake],
        ]));
    }

    private function planInvoices(string $branch, int $index, CarbonImmutable $month, Dice $dice): void
    {
        $purchases = intdiv($this->floor->demand->sales[$branch][$index] + $dice->between(0, self::SALES_PER_PURCHASE - 1), self::SALES_PER_PURCHASE);
        foreach (range(1, $purchases + $dice->between(1, 2)) as $number) {
            $day = $this->floor->workingDay($branch, $month->addDays($dice->between(1, 26)));
            $invoice = new Dice("invoice {$branch} {$month->format('Y-m')} {$number}");
            $this->at($branch, $day, 0.1 + 0.3 * $invoice->share(), fn () => ($number <= $purchases && $this->buyPieces($branch, $day, $invoice)) || $this->buyFrom($this->nextVendor($branch, $index, max(0, $number - $purchases - 1)), $branch, $day, $invoice));
        }
    }

    /**
     * Each branch buys from two of the shops in a month at most, and starts at another one.
     *
     * @return array{string, string, int, int}
     */
    public function nextVendor(string $branch, int $month, int $number = 0): array
    {
        return $this->turnOf('vendors', 3 * array_search($branch, $this->floor->branches(), true) + 2 * $month + $number);
    }

    /** @return array{string, string, int, int} the shop whose turn it is in this list of the file */
    private function turnOf(string $list, int $turn): array
    {
        return $this->papers[$list][$turn % count($this->papers[$list])];
    }

    /** @param array{string, string, int, int} $vendor */
    private function buyFrom(array $vendor, string $place, CarbonImmutable $day, Dice $dice): bool
    {
        [$name, $received, $least, $most] = $vendor;
        $this->receiveInvoice($place, $day, 'vendors', $name, $received, intdiv($dice->between($least, $most), 5) * 5, $dice);

        return true;
    }

    /** A few pieces of one product, which the branch asks the admin to add to its stock. */
    private function buyPieces(string $branch, CarbonImmutable $day, Dice $dice): bool
    {
        $workshop = $dice->pick($this->papers['workshops']);
        $products = array_filter($this->floor->plan->products, fn (array $entry, string $product): bool => in_array($entry['category'], $workshop[1], true)
            && ! $this->floor->plan->runsOut($product) && $this->floor->has($product) && $this->floor->plan->isSoldAt($product, $branch), ARRAY_FILTER_USE_BOTH);
        if ($products === []) {
            return false;
        }
        $product = $dice->pick(array_keys($products));
        $pieces = $dice->between(3, 6);
        $this->receivePieces($branch, $workshop[0], $products[$product], $pieces, $dice);
        $requests = app(ProductRequestService::class);
        $this->floor->at($branch, $day, 0.5, function () use ($requests, $branch, $product, $pieces): void {
            $request = $requests->submit($this->floor->keeperOf($branch), $this->floor->place($branch), [
                'type' => 'addition', 'product_id' => $this->floor->productId($product), 'quantity' => $pieces,
            ]);
            $this->floor->timeline->at($this->floor->nextTime(ShopFloor::WAREHOUSE, CarbonImmutable::now()->addHours(3), 0.25), fn () => $requests->review($this->floor->admin(), $request['id'], ['decision' => 'approve']));
        });

        return true;
    }

    /**
     * The invoice of a workshop for pieces of a product that a branch proposes: they come with it, today.
     *
     * @param  array{name: string, price: int|float, category: string}  $card
     */
    public function receiveProposed(string $branch, array $card, int $pieces): void
    {
        $workshop = array_find($this->papers['workshops'], fn (array $workshop): bool => in_array($card['category'], $workshop[1], true));
        $this->receivePieces($branch, $workshop[0], $card, $pieces, new Dice("invoice of the proposed {$card['name']}"));
    }

    /** @param array<string, mixed> $card */
    private function receivePieces(string $branch, string $workshop, array $card, int $pieces, Dice $dice): void
    {
        $total = max(20, (int) round($card['price'] * StockRooms::COST * $pieces / 5) * 5);
        $this->receiveInvoice($branch, $this->floor->calendar->dayPlayed(), 'workshops', $workshop, "{$pieces} قطع: {$card['name']}.", $total, $dice);
    }

    /** @param 'workshops'|'vendors' $kind */
    private function receiveInvoice(string $branch, CarbonImmutable $day, string $kind, string $vendor, string $received, int $total, Dice $dice): void
    {
        $papers = app(ExpensesVendorsService::class);
        $words = $this->papers['invoice_words'][$kind];
        $store = $this->floor->place($branch);
        $manager = $this->floor->keeperOf($branch);
        if ($branch === ShopFloor::ONLINE) {
            // It has no sales of its own to pay with.
            $this->management->cover($branch, $total * 100 + self::CHANGE, 'لفواتير المتجر الإلكتروني.');
        }
        $invoice = $papers->createVendorInvoice($store, $manager, [
            'request_key' => $dice->uuid(), 'vendor_name' => $vendor, 'total_amount' => (string) $total, 'received_note' => $received,
        ])['invoice']['id'];

        if ($dice->happens(30)) {
            $discount = max(5, intdiv($total, 20));
            $total -= $discount;
            $reason = $dice->pick($words['discounts']);
            $isWrong = $dice->happens(12);
            $this->after($branch, $day, 0, 0.55, function () use ($papers, $store, $manager, $invoice, $dice, $discount, $reason, $isWrong): void {
                $written = $papers->createVendorDiscount($store, $invoice, $manager, ['request_key' => $dice->uuid(), 'amount' => (string) ($isWrong ? $discount + 5 : $discount), 'reason' => $reason])['discount']['id'];
                if ($isWrong) {
                    $this->adminLater(fn () => $papers->correctVendorDiscount($written, $this->floor->admin(), ['amount' => (string) $discount, 'discount_reason' => $reason, 'reason' => $this->papers['invoice_corrections']['discount']]));
                }
            });
        }
        $first = $total < 80 || $dice->happens(35) ? $total : intdiv($total, 10) * 5;
        if ($dice->happens(40)) {
            $note = $dice->pick($first < $total ? $words['rest'] : $words['notes']);
            $isExplained = $dice->happens(12);
            $this->after($branch, $day, 1, 0.4, function () use ($papers, $store, $manager, $invoice, $dice, $note, $isExplained): void {
                $written = $papers->createVendorNote($store, $invoice, $manager, ['request_key' => $dice->uuid(), 'body' => $note])['note']['id'];
                if ($isExplained) {
                    $this->adminLater(fn () => $papers->correctVendorNote($written, $this->floor->admin(), ['body' => $note.$this->papers['invoice_corrections']['note_added'], 'reason' => $this->papers['invoice_corrections']['note']]));
                }
            });
        }
        $wait = 0;
        if ($dice->happens(12)) {
            $wait = $dice->between(4, 8);
            $reason = $dice->pick($words['holds']);
            $this->after($branch, $day, 1, 0.6, fn () => $papers->updateInvoiceStatus($store, $invoice, $manager, ['status' => 'on_hold', 'hold_reason' => $reason]));
            $this->after($branch, $day, 1 + $wait, 0.3, fn () => $papers->updateInvoiceStatus($store, $invoice, $manager, ['status' => 'open']));
        }
        $parts = array_values(array_filter([[$wait + 2, $first], [$wait + $dice->between(12, 24), $total - $first]], fn (array $part): bool => $part[1] > 0));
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
        $this->after($branch, $received, $days, 0.7, function () use ($branch, $invoice, $received, $parts, $dice, $days, $amount): void {
            $rest = array_slice($parts, 1);
            if ($this->floor->cash($branch) - $amount * 100 < self::CHANGE) {
                $this->payInvoice($branch, $invoice, $received, [[$days + 4, $amount], ...$rest], $dice);

                return;
            }
            $papers = app(ExpensesVendorsService::class);
            $store = $this->floor->place($branch);
            $manager = $this->floor->keeperOf($branch);
            $isWrong = $rest !== [] && $dice->happens(12);
            $written = $papers->createVendorPayment($store, $invoice, $manager, ['request_key' => $dice->uuid(), 'amount' => (string) ($isWrong ? $amount + 10 : $amount)])['payment']['id'];
            if ($isWrong) {
                $this->adminLater(fn () => $papers->correctVendorPayment($written, $this->floor->admin(), ['amount' => (string) $amount, 'note' => null, 'reason' => $this->papers['invoice_corrections']['payment']]));
            }
            if ($rest !== []) {
                $this->payInvoice($branch, $invoice, $received, $rest, $dice);

                return;
            }
            if (! $isWrong && $dice->happens(8)) {
                $papers->createVendorPayment($store, $invoice, $manager, ['request_key' => $dice->uuid(), 'amount' => (string) $dice->between(5, 12), 'note' => $this->papers['invoice_extra']]);
            }
            $papers->updateInvoiceStatus($store, $invoice, $manager, ['status' => 'closed']);
        });
    }

    /** The admin looks at the papers of the branches in the office, the next morning at the latest. */
    private function adminLater(Closure $event): void
    {
        $this->floor->timeline->at($this->floor->nextTime(ShopFloor::WAREHOUSE, CarbonImmutable::now()->addHours(2), 0.35), $event);
    }

    private function after(string $branch, CarbonImmutable $day, int $days, float $share, Closure $event): void
    {
        $this->at($branch, $this->floor->workingDay($branch, $day->addDays($days)), $share, $event);
    }

    private function at(string $branch, CarbonImmutable $day, float $share, Closure $event): void
    {
        $this->floor->at($branch, $day, $share, $event);
    }
}

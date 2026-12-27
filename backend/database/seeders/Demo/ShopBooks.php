<?php

namespace Database\Seeders\Demo;

use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Models\DamagedInventoryUnit;
use App\Models\OrderItemAllocation;
use App\Models\StockTransfer;
use App\Models\StockTransferEvent;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryFunding;
use App\Models\TreasuryMovement;
use App\Models\TreasuryMovementReversal;
use App\Models\TreasuryVarianceAdjustment;
use App\Models\TreasuryWithdrawal;
use App\Models\User;
use App\Services\backoffice\DailyStockLogService;
use App\Services\treasury\FinancialReportService;
use App\Support\BusinessDay;
use Illuminate\Support\Collection;

/**
 * Compares what the pages of each location say with each other (#420): its stock with everything
 * that went in and out, its treasury with the papers behind it, and its report of the whole time and of each
 * month with its daily log.
 */
final class ShopBooks
{
    /** @var list<array{store: string, what: string, expected: string, found: string}> */
    private array $differences = [];

    public function __construct(
        private readonly DailyStockLogService $dailyLog,
        private readonly FinancialReportService $reports,
    ) {}

    /** @return list<array{store: string, what: string, expected: string, found: string}> empty when everything agrees */
    public function differences(): array
    {
        $this->differences = [];
        $admin = User::query()->where('type', 'admin')->firstOrFail();
        $days = $this->days();
        $moved = collect();
        $logged = collect();
        foreach ($days as $day) {
            $log = $this->dailyLog->forAdmin(date: $day);
            $moved->push(...$log['movements']);
            $logged->push(...array_map(fn (array $entry): array => [...$entry, 'month' => substr($day, 0, 7)], $log['entries']));
        }
        $months = collect($days)->groupBy(fn (string $day): string => substr($day, 0, 7));

        foreach (Store::query()->orderBy('id')->get() as $store) {
            $this->compareStock($store, $moved->where('store_id', $store->id));
            $report = $this->reports->report($admin, $days[0], end($days), $store->id);
            $entries = $logged->where('store_id', $store->id);
            $this->compareReport($store, $report, $entries);
            foreach ($months as $month => $itsDays) {
                $this->compareReport($store, $this->reports->report($admin, $itsDays->first(), $itsDays->last(), $store->id), $entries->where('month', $month), " in {$month}");
            }
            $this->compareTreasury($store, $report, $this->reports->treasury($admin, end($days), $store->id));
        }

        return $this->differences;
    }

    /** @return non-empty-list<string> every business day from the first movement of stock or money to today */
    private function days(): array
    {
        $first = collect([StoreStockBalance::query()->min('created_at'), TreasuryMovement::query()->min('posted_at')])->filter()->min();
        $day = $first === null ? BusinessDay::today() : BusinessDay::containing(now()->parse($first, 'UTC'));
        $today = BusinessDay::today()->date();
        $days = [];
        while ($day->date() < $today) {
            $days[] = $day->date();
            $day = BusinessDay::containing($day->endUtc());
        }

        return [...$days, $today];
    }

    /** @param  Collection<int, array<string, mixed>>  $movements  the location's rows in the daily log */
    private function compareStock(Store $store, Collection $movements): void
    {
        $expected = [];
        $add = function (?int $productId, int $quantity) use (&$expected): void {
            $expected[$productId ?? 0] = ($expected[$productId ?? 0] ?? 0) + $quantity;
        };
        foreach ($movements->whereNotNull('quantity_delta') as $movement) {
            $add($movement['product_id'], $movement['quantity_delta']);
        }

        // The daily log has no row for the five below.
        $damagedHere = DamagedInventoryUnit::query()->where('classified_store_id', $store->id)
            ->whereNull('product_cart_id')->where('classification_reason', '!=', 'in_store_sale_return')->get();
        foreach ($damagedHere as $unit) {
            $add($unit->product_id, -1);
        }
        foreach (DamagedInventoryUnit::query()->where('repair_received_store_id', $store->id)->where('status', 'released')->get() as $unit) {
            $add($unit->product_id, 1);
        }
        $lost = StockTransferEvent::query()->with('transfer')->where('event_type', 'lost')
            ->whereHas('transfer', fn ($query) => $query->where('from_store_id', $store->id)->whereNull('order_item_allocation_id'))->get();
        foreach ($lost as $event) {
            $add($event->transfer->product_id, -$event->quantity);
        }
        // An order's missing pieces left with the order, and stand here again while somebody looks for them (ADR 0064).
        foreach (StockTransfer::query()->whereNotNull('order_item_allocation_id')->where('from_store_id', $store->id)->get() as $transfer) {
            $add($transfer->product_id, $transfer->outstandingQuantity());
        }
        // A cancelled order gives back what its source still had, and the online store keeps what it received.
        $returned = OrderItemAllocation::query()->with('productCart')
            ->where(fn ($query) => $query->where('store_id', $store->id)->where('fulfillment_status', 'cancelled_at_source'))
            ->when($store->system_key === 'online-store', fn ($query) => $query->orWhere('fulfillment_status', 'cancelled_received'))->get();
        foreach ($returned as $allocation) {
            $add($allocation->productCart->product_id, $allocation->quantity);
        }

        $found = StoreStockBalance::query()->where('store_id', $store->id)->pluck('quantity', 'product_id')->map(intval(...))->all();
        foreach (array_keys($expected + $found) as $productId) {
            $this->compare($store, "stock of product {$productId}", (string) ($expected[$productId] ?? 0), (string) ($found[$productId] ?? 0));
        }
    }

    /**
     * @param  array<string, mixed>  $report
     * @param  Collection<int, array<string, mixed>>  $entries  the location's activity in the daily log
     */
    private function compareReport(Store $store, array $report, Collection $entries, string $when = ''): void
    {
        $inBranch = $report['sales_by_channel']['in_store'];
        $online = $report['sales_by_channel']['online'];
        $pairs = [
            'sales in the branch' => [$inBranch['sales_amount'], 'pos_sale'],
            'online sales' => [$online['sales_amount'], 'online_sale'],
            'expenses' => [$report['expenses']['expense_total'], 'expense'],
        ];
        if ($store->kind === 'physical') {
            $pairs['refunds in the branch'] = [$inBranch['refunds_amount'], 'pos_return'];
            $pairs['refunds of online orders'] = [$online['refunds_amount'], 'online_return'];
        }
        foreach ($pairs as $what => [$reported, $type]) {
            $this->compareMoney($store, "{$what}, report and daily log{$when}", $this->cents($reported), $this->sum($entries->where('type', $type), 'amount'));
        }
    }

    /**
     * @param  array<string, mixed>  $report
     * @param  array<string, mixed>  $treasury  the treasury page of today
     */
    private function compareTreasury(Store $store, array $report, array $treasury): void
    {
        $movements = TreasuryMovement::query()->where('store_id', $store->id)->orderBy('posted_at')->orderBy('id')->get();
        $isBranch = $store->kind === 'physical';
        $papers = [
            'pos_sale' => $this->cents($report['sales_by_channel']['in_store']['sales_amount']),
            'pos_return_refund' => $isBranch ? -$this->cents($report['sales_by_channel']['in_store']['refunds_amount']) : 0,
            'customer_return_refund' => $isBranch ? -$this->cents($report['sales_by_channel']['online']['refunds_amount']) : 0,
            'store_expense' => -$this->cents($report['expenses']['expense_total']),
            'vendor_invoice_payment' => -$this->cents($report['expenses']['vendor_payment_total']),
            'branch_settlement_sent' => -$this->sum(BranchSettlement::query()->where('online_store_id', $store->id)->get(), 'sent_amount'),
            'branch_settlement_receipt' => $this->sum(BranchSettlementEvent::query()->where('event_type', 'receipt')->where('received_at_store_id', $store->id)->get(), 'amount'),
            'treasury_withdrawal' => -$this->sum(TreasuryWithdrawal::query()->where('source_store_id', $store->id)->get(), 'amount'),
            'site_cash_funding' => $this->sum(TreasuryFunding::query()->where('destination_store_id', $store->id)->get(), 'amount'),
            'treasury_variance_adjustment' => $this->sum(TreasuryVarianceAdjustment::query()->where('store_id', $store->id)->get(), 'variance_amount'),
            'treasury_movement_reversal' => $this->sum(TreasuryMovementReversal::query()->where('store_id', $store->id)->get(), 'store_signed_amount'),
        ];
        foreach ($papers as $type => $cents) {
            // A corrected expense keeps its first movement and adds one that takes the difference back.
            $posted = $movements->whereIn('movement_type', $type === 'store_expense' ? ['store_expense', 'store_expense_reversal'] : [$type]);
            $this->compareMoney($store, "treasury movements of {$type}", $cents, $this->sum($posted, 'signed_amount'));
        }
        $this->compareMoney($store, 'treasury balance', array_sum($papers), $this->cents($treasury['calculated_balance']));

        $balance = 0;
        foreach ($movements as $movement) {
            $balance += $this->cents($movement->signed_amount);
            if ($balance < 0) {
                $this->differences[] = ['store' => $store->name, 'what' => "treasury balance at {$movement->posted_at}", 'expected' => '0.00 or more', 'found' => Money::text($balance)];

                return;
            }
        }
    }

    private function compareMoney(Store $store, string $what, int $expected, int $found): void
    {
        $this->compare($store, $what, Money::text($expected), Money::text($found));
    }

    private function compare(Store $store, string $what, string $expected, string $found): void
    {
        if ($expected !== $found) {
            $this->differences[] = ['store' => $store->name, 'what' => $what, 'expected' => $expected, 'found' => $found];
        }
    }

    /** @param  Collection<int, mixed>  $rows */
    private function sum(Collection $rows, string $column): int
    {
        return $rows->sum(fn ($row): int => $this->cents(data_get($row, $column)));
    }

    private function cents(int|float|string|null $amount): int
    {
        return (int) round((float) $amount * 100);
    }
}

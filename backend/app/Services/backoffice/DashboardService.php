<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\OrderItemAllocation;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\treasury\BranchSettlementService;
use App\Support\ApiPresenter;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

class DashboardService
{
    public function __construct(private readonly BranchSettlementService $branchSettlementService) {}

    /** @return array<string, mixed> */
    public function forBranch(Store $branch, User $actor): array
    {
        abort_unless(
            $actor->type === 'store-manager'
            && (int) $actor->storeManager?->store?->id === (int) $branch->id
            && $branch->kind === 'physical'
            && ApiPresenter::normalizeStoreStatus($branch->status) === 'active',
            403,
        );

        $timezone = config('app.timezone');
        $asOf = CarbonImmutable::now($timezone);
        $start = $asOf->startOfDay();
        $end = $start->addDay();
        $transferQuery = StockTransfer::query()
            ->where('from_store_id', $branch->id)
            ->where('status', 'awaiting_sender')
            ->latest('id');
        $transferItems = $transferQuery->limit(5)->get(['id', 'product_name', 'quantity']);

        $settlementData = $this->branchSettlementService->branchIndex($actor);
        $openSettlements = collect($settlementData['settlements'])
            ->whereIn('status', ['in_transit', 'shortage'])
            ->sortByDesc('id')
            ->values();
        $settlementItems = $openSettlements->take(5)->map(fn (array $settlement): array => [
            'id' => $settlement['id'],
            'reference' => $settlement['reference'],
            'label' => $settlement['reference'],
            'destination' => 'settlements',
            'options' => ['settlementId' => $settlement['id']],
        ]);

        $allocationQuery = OrderItemAllocation::query()
            ->where('store_id', $branch->id)
            ->where('fulfillment_status', 'reserved')
            ->whereHas('productCart.cart', fn ($query) => $query
                ->whereNotNull('status')
                ->whereNotIn('status', ['in-progres', 'in_progress', 'cart', 'cancelled', 'canceled', 'ملغي']))
            ->with('productCart.cart:id,order_number')
            ->latest('id');
        $allocationItems = $allocationQuery->limit(5)->get()->map(fn (OrderItemAllocation $allocation): array => [
            'id' => $allocation->id,
            'reference' => $allocation->productCart?->cart?->order_number ?? (string) $allocation->id,
            'label' => $allocation->productCart?->cart?->order_number ?? (string) $allocation->id,
            'destination' => 'order-fulfillment-tasks',
            'options' => ['allocationId' => $allocation->id],
        ]);

        return [
            'scope' => 'branch',
            'as_of' => $asOf->toIso8601String(),
            'business_date' => $start->toDateString(),
            'tasks' => [
                $this->task('outgoing_transfers_awaiting_dispatch', $transferQuery->count(), 'stock-transfers', $transferItems->map(fn (StockTransfer $transfer): array => [
                    'id' => $transfer->id,
                    'reference' => $transfer->reference(),
                    'label' => $transfer->product_name,
                    'destination' => 'stock-transfers',
                    'options' => ['transferId' => $transfer->id],
                ])),
                $this->task('branch_settlements_awaiting_receipt', $openSettlements->count(), 'settlements', $settlementItems),
                $this->task('order_allocations_awaiting_handoff', $allocationQuery->count(), 'order-fulfillment-tasks', $allocationItems),
            ],
            'metrics' => [
                $this->metric('today_pos_sales', $this->money(InStoreSale::query()
                    ->where('store_id', $branch->id)
                    ->where('confirmed_at', '>=', $start)
                    ->where('confirmed_at', '<', $end)
                    ->sum('total')), 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('today_return_refunds', $this->money(-TreasuryMovement::query()
                    ->where('store_id', $branch->id)
                    ->where('movement_type', 'customer_return_refund')
                    ->where('posted_at', '>=', $start)
                    ->where('posted_at', '<', $end)
                    ->where('signed_amount', '<', 0)
                    ->sum('signed_amount')), 'financial-reports', ['tab' => 'returns', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('current_treasury_balance', $this->money(TreasuryMovement::query()
                    ->where('store_id', $branch->id)
                    ->sum('signed_amount')), 'financial-reports', ['tab' => 'treasury', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('branch_receivable', (float) $settlementData['summary']['receivable_amount'], 'financial-reports', ['tab' => 'settlements', 'filters' => ['date' => $start->toDateString()]]),
            ],
        ];
    }

    /** @return array<string, mixed> */
    public function forOnline(User $actor): array
    {
        $onlineStore = $actor->storeManager?->store;
        abort_unless(
            $actor->type === 'online-manager'
            && $onlineStore?->system_key === 'online-store'
            && ApiPresenter::normalizeStoreStatus($onlineStore->status) === 'active',
            403,
        );

        $timezone = config('app.timezone');
        $asOf = CarbonImmutable::now($timezone);
        $start = $asOf->startOfDay();
        $end = $start->addDay();
        $terminalStatuses = [
            'in-progres', 'in_progress', 'cart',
            'cancelled', 'canceled', 'ملغي',
            'shipped', 'تم الشحن',
            'completed', 'delivered', 'مكتمل',
            'returned', 'مرتجع',
        ];
        $nonSalesStatuses = ['in-progres', 'in_progress', 'cart', 'cancelled', 'canceled', 'ملغي'];

        $incomingQuery = OrderItemAllocation::query()
            ->where('fulfillment_status', 'in_transit')
            ->whereHas('productCart.cart', fn ($query) => $query
                ->whereNotNull('status')
                ->whereNotIn('status', $terminalStatuses))
            ->with(['store:id,name', 'productCart.cart:id,order_number'])
            ->latest('id');
        $incomingItems = $incomingQuery->limit(5)->get()->map(fn (OrderItemAllocation $allocation): array => [
            'id' => $allocation->id,
            'reference' => $allocation->productCart?->cart?->order_number ?? (string) $allocation->id,
            'label' => $allocation->productCart?->cart?->order_number ?? (string) $allocation->id,
            'destination' => 'online-orders',
            'options' => [
                'orderId' => $allocation->productCart?->cart?->id,
                'allocationId' => $allocation->id,
            ],
        ]);

        $readyOrderQuery = Cart::query()
            ->whereNotNull('status')
            ->whereNotIn('status', $terminalStatuses)
            ->whereHas('productCarts.allocations')
            ->whereDoesntHave('productCarts.allocations', fn ($query) => $query->whereNotIn('fulfillment_status', ['received', 'replaced']))
            ->with('productCarts.allocations:id,product_cart_id,fulfillment_status')
            ->latest('id');
        $readyOrderItems = $readyOrderQuery->limit(5)->get(['id', 'order_number'])->map(fn (Cart $cart): array => [
            'id' => $cart->id,
            'reference' => $cart->order_number ?? (string) $cart->id,
            'label' => $cart->order_number ?? (string) $cart->id,
            'destination' => 'online-orders',
            'options' => ['orderId' => $cart->id],
        ]);

        $settlementData = $this->branchSettlementService->onlineIndex($actor);
        $branchReceivables = collect($settlementData['branches'])->sum('receivable_amount');

        return [
            'scope' => 'online',
            'as_of' => $asOf->toIso8601String(),
            'business_date' => $start->toDateString(),
            'tasks' => [
                $this->task('incoming_allocations_awaiting_receipt', $incomingQuery->count(), 'online-orders', $incomingItems),
                $this->task('orders_ready_to_ship', $readyOrderQuery->count(), 'online-orders', $readyOrderItems),
            ],
            'metrics' => [
                $this->metric('today_online_sales', $this->money(Cart::query()
                    ->whereNotNull('status')
                    ->whereNotIn('status', $nonSalesStatuses)
                    ->whereRaw('COALESCE(placed_at, created_at) >= ?', [$start])
                    ->whereRaw('COALESCE(placed_at, created_at) < ?', [$end])
                    ->sum('total_price_after_coupon')), 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('today_return_refunds', $this->money(-TreasuryMovement::query()
                    ->where('movement_type', 'customer_return_refund')
                    ->where('posted_at', '>=', $start)
                    ->where('posted_at', '<', $end)
                    ->where('signed_amount', '<', 0)
                    ->sum('signed_amount')), 'financial-reports', ['tab' => 'returns', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('current_treasury_balance', $this->money(TreasuryMovement::query()
                    ->where('store_id', $onlineStore->id)
                    ->sum('signed_amount')), 'financial-reports', ['tab' => 'treasury', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('branch_receivables', $this->money($branchReceivables), 'financial-reports', ['tab' => 'settlements', 'filters' => ['date' => $start->toDateString()]]),
            ],
        ];
    }

    /** @return array<string, mixed> */
    public function forAdmin(User $actor): array
    {
        abort_unless($actor->type === 'admin', 403);

        $timezone = config('app.timezone');
        $asOf = CarbonImmutable::now($timezone);
        $start = $asOf->startOfDay();
        $end = $start->addDay();
        $transferQuery = StockTransfer::query()
            ->where('status', 'shortage')
            ->with(['fromStore:id,name', 'toStore:id,name'])
            ->latest('id');
        $transferItems = $transferQuery->limit(5)->get();
        $settlementData = $this->branchSettlementService->adminIndex($actor);
        $shortSettlements = collect($settlementData['settlements'])
            ->where('status', 'shortage')
            ->sortByDesc('id')
            ->values();

        $onlineStore = Store::query()->where('system_key', 'online-store')->first();
        $physicalStores = Store::query()->where('kind', 'physical')->orderBy('name')->get(['id', 'name', 'kind']);
        $salesByStore = InStoreSale::query()
            ->whereIn('store_id', $physicalStores->pluck('id'))
            ->where('confirmed_at', '>=', $start)
            ->where('confirmed_at', '<', $end)
            ->selectRaw('store_id, SUM(total) as sales_amount')
            ->groupBy('store_id')
            ->pluck('sales_amount', 'store_id');
        $refundsByStore = TreasuryMovement::query()
            ->where('movement_type', 'customer_return_refund')
            ->where('posted_at', '>=', $start)
            ->where('posted_at', '<', $end)
            ->where('signed_amount', '<', 0)
            ->selectRaw('store_id, SUM(signed_amount) as amount')
            ->groupBy('store_id')
            ->pluck('amount', 'store_id');
        $treasuryByStore = TreasuryMovement::query()
            ->selectRaw('store_id, SUM(signed_amount) as balance')
            ->groupBy('store_id')
            ->pluck('balance', 'store_id');
        $receivablesByStore = collect($settlementData['branches'])->pluck('receivable_amount', 'id');
        $onlineSales = $onlineStore ? $this->onlineSales($start, $end) : 0.0;
        $branchSales = $this->money($salesByStore->sum());
        $totalRefunds = $this->money(-$refundsByStore->sum());
        $totalTreasury = $this->money($treasuryByStore->sum());
        $totalReceivable = $this->money($receivablesByStore->sum());

        $sites = $physicalStores->map(fn (Store $store): array => [
            'store_id' => $store->id,
            'store_name' => $store->name,
            'kind' => 'branch',
            'sales_amount' => $this->money($salesByStore->get($store->id, 0)),
            'refunds_amount' => $this->money(-$refundsByStore->get($store->id, 0)),
            'treasury_balance' => $this->money($treasuryByStore->get($store->id, 0)),
            'receivable_amount' => $this->money($receivablesByStore->get($store->id, 0)),
        ])->values();
        if ($onlineStore) {
            $sites->prepend([
                'store_id' => $onlineStore->id,
                'store_name' => $onlineStore->name,
                'kind' => 'online',
                'sales_amount' => $onlineSales,
                'refunds_amount' => 0.0,
                'treasury_balance' => $this->money($treasuryByStore->get($onlineStore->id, 0)),
                'receivable_amount' => 0.0,
            ]);
        }

        return [
            'scope' => 'admin',
            'as_of' => $asOf->toIso8601String(),
            'business_date' => $start->toDateString(),
            'tasks' => [
                $this->task('transfer_differences_awaiting_review', $transferQuery->count(), 'stock-transfers', $transferItems->map(fn (StockTransfer $transfer): array => [
                    'id' => $transfer->id,
                    'reference' => $transfer->reference(),
                    'label' => $transfer->product_name,
                    'location' => $transfer->fromStore?->name,
                    'destination' => 'stock-transfers',
                    'options' => ['transferId' => $transfer->id],
                ])),
                $this->task('settlements_with_shortfalls', $shortSettlements->count(), 'branch-settlements', $shortSettlements->take(5)->map(fn (array $settlement): array => [
                    'id' => $settlement['id'],
                    'reference' => $settlement['reference'],
                    'label' => $settlement['branch']['name'].' · '.$settlement['reference'],
                    'destination' => 'branch-settlements',
                    'options' => ['settlementId' => $settlement['id']],
                ])),
            ],
            'metrics' => [
                $this->metric('today_online_sales', $onlineSales, 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('today_branch_pos_sales', $branchSales, 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('today_return_refunds', $totalRefunds, 'financial-reports', ['tab' => 'returns', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('current_treasury_balance', $totalTreasury, 'financial-reports', ['tab' => 'treasury', 'filters' => ['date' => $start->toDateString()]]),
                $this->metric('branch_receivables', $totalReceivable, 'financial-reports', ['tab' => 'settlements', 'filters' => ['date' => $start->toDateString()]]),
            ],
            'sites' => $sites->all(),
        ];
    }

    private function onlineSales(CarbonImmutable $start, CarbonImmutable $end): float
    {
        return $this->money(Cart::query()
            ->whereNotNull('status')
            ->whereNotIn('status', ['in-progres', 'in_progress', 'cart', 'cancelled', 'canceled', 'ملغي'])
            ->whereRaw('COALESCE(placed_at, created_at) >= ?', [$start])
            ->whereRaw('COALESCE(placed_at, created_at) < ?', [$end])
            ->sum('total_price_after_coupon'));
    }

    /** @param Collection<int, array<string, mixed>> $items
     * @return array<string, mixed>
     */
    private function task(string $key, int $count, string $destination, Collection $items): array
    {
        return [
            'key' => $key,
            'count' => $count,
            'destination' => $destination,
            'items' => $items->values()->all(),
        ];
    }

    /** @param array<string, mixed> $options
     * @return array<string, mixed>
     */
    private function metric(string $key, float $amount, string $destination, array $options): array
    {
        return compact('key', 'amount', 'destination') + ['options' => $options];
    }

    private function money(float|string|int $amount): float
    {
        return round((float) $amount, 2);
    }
}

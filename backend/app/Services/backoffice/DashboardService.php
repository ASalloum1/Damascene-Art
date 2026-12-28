<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\ProductRequest;
use App\Models\Shipping;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\treasury\BranchSettlementService;
use App\Services\treasury\FinancialReportService;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\StaffText;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

class DashboardService
{
    /** How many rows of each kind of work a home lists, the longest waiting first. The counts are always of all that waits. */
    private const LISTED = 8;

    /** Fewer for the admin, whose table of stores stands under the list. */
    private const LISTED_FOR_ADMIN = 5;

    public function __construct(
        private readonly BranchSettlementService $branchSettlementService,
        private readonly FinancialReportService $financialReportService,
        private readonly SalesPaceService $salesPaceService,
    ) {}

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

        $timezone = BusinessDay::timezone();
        $asOf = CarbonImmutable::now($timezone)->startOfSecond();
        $day = BusinessDay::containing($asOf);
        $start = $day->startUtc();
        $end = $day->endUtc();

        $transferQuery = StockTransfer::query()
            ->where('from_store_id', $branch->id)
            ->where('status', 'awaiting_sender')
            ->with('toStore:id,name,kind')
            ->oldest()
            ->oldest('id');
        $transferItems = $transferQuery->limit(self::LISTED)->get();

        $incomingTransferQuery = StockTransfer::query()
            ->where('to_store_id', $branch->id)
            ->where('status', 'in_transit')
            ->with('fromStore:id,name,kind')
            ->orderByRaw('COALESCE(shipped_at, updated_at)')
            ->oldest('id');
        $incomingTransferItems = $incomingTransferQuery->limit(self::LISTED)->get();

        $shortTransferQuery = $this->shortTransfers()->where('from_store_id', $branch->id);
        $shortTransferItems = $shortTransferQuery->limit(self::LISTED)->get();

        $settlementData = $this->branchSettlementService->branchIndex($actor);
        $openSettlements = collect($settlementData['settlements'])
            ->whereIn('status', ['in_transit', 'shortage'])
            ->sortBy([['sent_at', 'asc'], ['id', 'asc']])
            ->values();
        $settlementItems = $openSettlements->take(self::LISTED)->map(fn (array $settlement): array => [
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
            ->with(['productCart.cart:id,order_number', 'productCart:id,cart_id,product_id,product_snapshot', 'productCart.product:id,image'])
            ->oldest()
            ->oldest('id');
        ['orders' => $ordersToPrepare, 'allocations' => $allocationModels] = $this->wholeOrders($allocationQuery, self::LISTED);
        $allocationItems = $allocationModels->map(fn (OrderItemAllocation $allocation): array => [
            'id' => $allocation->id,
            'reference' => $allocation->productCart?->cart?->order_number ?? (string) $allocation->id,
            'label' => $allocation->productCart?->cart?->order_number ?? (string) $allocation->id,
            'destination' => 'order-fulfillment-tasks',
            'options' => ['allocationId' => $allocation->id],
        ]);

        $todayPosQuery = InStoreSale::query()
            ->where('store_id', $branch->id)
            ->where('confirmed_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('confirmed_at', '<', $end->format('Y-m-d H:i:s'));
        $todayPosSalesCents = $this->sumCents($todayPosQuery->get(['total'])->pluck('total'));
        $todayPosOrdersCount = (clone $todayPosQuery)->count();

        $siteTreasury = $this->financialReportService->workbenchSiteTreasury($branch, $asOf);
        $summary = $settlementData['summary'];
        $receivables = [
            'receivable_amount' => $this->moneyString($this->cents($summary['receivable_amount'] ?? 0)),
            'available_amount' => $this->moneyString($this->cents($summary['available_amount'] ?? 0)),
            'in_transit_amount' => $this->moneyString($this->cents($summary['in_transit_amount'] ?? 0)),
            'under_review_amount' => $this->moneyString($this->cents($summary['shortage_amount'] ?? 0)),
        ];

        $workbenchTasks = [];
        foreach ($openSettlements->take(self::LISTED) as $settlement) {
            $sent = $this->moneyString($this->cents($settlement['sent_amount'] ?? 0));
            $outstanding = $this->moneyString($this->cents($settlement['outstanding_amount'] ?? $settlement['sent_amount'] ?? 0));
            $sentText = StaffText::money($sent);
            $remainingText = StaffText::money($outstanding);
            $workbenchTasks[] = [
                'id' => 'br-st-'.$settlement['id'],
                'key' => 'branch_settlements_awaiting_receipt',
                'item_id' => $settlement['id'],
                'category' => 'settlement',
                'sub_type' => 'settlement_receipt',
                'priority' => 'high',
                'ref' => $settlement['reference'],
                'time' => $this->formatTime($settlement['sent_at'] ?? null, $timezone),
                'since' => $settlement['sent_at'] ?? null,
                'site_id' => $branch->id,
                'destination' => 'settlements',
                'options' => ['settlementId' => $settlement['id']],
                'action_type' => 'confirm_settlement_receipt',
                'action_payload' => [
                    'settlement_id' => $settlement['id'],
                    'sent_amount' => $sent,
                    'outstanding_amount' => $outstanding,
                    // The branch has counted it once and it was short: the stores manager knows, and the rest may still come.
                    'reported_short' => $settlement['status'] === 'shortage',
                ],
                'ar' => [
                    'type_label' => 'دفعة بانتظار الاستلام',
                    'title' => 'عدّ واستلام دفعة تسديد من الأونلاين',
                    'subtitle' => "مرسلة بقيمة {$sentText} (المتبقي {$remainingText}) لتسديد مستحق {$branch->name}",
                    'counterparty' => 'المتجر الإلكتروني',
                    'cta' => 'عدّ وتأكيد الاستلام',
                    'destination' => 'التقارير والإحصائيات · مستحقات الأونلاين',
                ],
                'en' => [
                    'type_label' => 'Settlement Awaiting Receipt',
                    'title' => 'Count & confirm settlement from Online',
                    'subtitle' => "Dispatched {$sentText} ({$remainingText} remaining) toward {$branch->name} receivable",
                    'counterparty' => 'Online Store',
                    'cta' => 'Count & Confirm',
                    'destination' => 'Reports & Analytics · Online Receivables',
                ],
            ];
        }

        foreach ($transferItems as $transfer) {
            $toName = $transfer->toStore?->name ?? '';
            $toNameEn = $this->englishStoreName($transfer->toStore);
            $pieces = StaffText::count('piece', $transfer->quantity);
            $piecesEn = StaffText::count('piece', $transfer->quantity, 'en');
            $workbenchTasks[] = [
                'id' => 'br-tr-out-'.$transfer->id,
                'key' => 'outgoing_transfers_awaiting_dispatch',
                'item_id' => $transfer->id,
                'category' => 'transfer',
                'sub_type' => 'outgoing_transfer',
                'priority' => 'normal',
                'ref' => $transfer->reference(),
                'time' => $this->formatTime($transfer->created_at?->toIso8601String(), $timezone),
                'since' => $this->since($transfer->created_at),
                'image' => $transfer->product_image,
                'quantity' => $transfer->quantity,
                'site_id' => $branch->id,
                'destination' => 'stock-transfers',
                'options' => ['transferId' => $transfer->id],
                'action_type' => 'ship_transfer',
                'action_payload' => [
                    'transfer_id' => $transfer->id,
                    'quantity' => $transfer->quantity,
                ],
                'ar' => [
                    'type_label' => 'تحويل بانتظار الإرسال',
                    'title' => $transfer->product_name,
                    'subtitle' => "الكمية: {$pieces} · الوجهة: {$toName} · بانتظار تأكيد الإرسال",
                    'counterparty' => "إلى {$toName}",
                    'cta' => 'تأكيد الإرسال',
                    'destination' => 'إدارة المنتجات · التحويلات',
                ],
                'en' => [
                    'type_label' => 'Transfer Awaiting Dispatch',
                    'title' => $transfer->product_name,
                    'subtitle' => "Qty: {$piecesEn} · Destination: {$toNameEn} · Awaiting sender confirmation",
                    'counterparty' => "To {$toNameEn}",
                    'cta' => 'Confirm Dispatch',
                    'destination' => 'Products Management · Transfers',
                ],
            ];
        }

        foreach ($incomingTransferItems as $transfer) {
            $fromName = $transfer->fromStore?->name ?? '';
            $fromNameEn = $this->englishStoreName($transfer->fromStore);
            $pieces = StaffText::count('piece', $transfer->quantity);
            $piecesEn = StaffText::count('piece', $transfer->quantity, 'en');
            $workbenchTasks[] = [
                'id' => 'br-tr-in-'.$transfer->id,
                'key' => 'incoming_transfers_awaiting_receipt',
                'item_id' => $transfer->id,
                'category' => 'transfer',
                'sub_type' => 'incoming_transfer',
                'priority' => 'normal',
                'ref' => $transfer->reference(),
                'time' => $this->formatTime($transfer->updated_at?->toIso8601String(), $timezone),
                'since' => $this->since($transfer->shipped_at ?? $transfer->updated_at),
                'image' => $transfer->product_image,
                'quantity' => $transfer->quantity,
                'site_id' => $branch->id,
                'destination' => 'stock-transfers',
                'options' => ['transferId' => $transfer->id],
                'action_type' => 'receive_transfer',
                'action_payload' => [
                    'transfer_id' => $transfer->id,
                    'sent_quantity' => $transfer->quantity,
                ],
                'ar' => [
                    'type_label' => 'تحويل وارد للعدّ',
                    'title' => $transfer->product_name,
                    'subtitle' => "الكمية المرسلة: {$pieces} من {$fromName} · بانتظار العدّ والاستلام",
                    'counterparty' => "من {$fromName}",
                    'cta' => 'عدّ واستلام',
                    'destination' => 'إدارة المنتجات · التحويلات',
                ],
                'en' => [
                    'type_label' => 'Incoming Transfer to Count',
                    'title' => $transfer->product_name,
                    'subtitle' => "Sent: {$piecesEn} from {$fromNameEn} · Awaiting count & receipt",
                    'counterparty' => "From {$fromNameEn}",
                    'cta' => 'Count & Receive',
                    'destination' => 'Products Management · Transfers',
                ],
            ];
        }

        foreach ($shortTransferItems as $transfer) {
            ['title' => $title, 'route' => $route] = $this->shortTransferText($transfer);
            // The sender looks for the pieces, and then the admin approves what was found (#71).
            [$turn, $turnEn] = $transfer->receivableQuantity() > 0
                ? ['ابحث عنها عندك', 'Look for them at your branch']
                : ['بانتظار اعتماد مدير المتاجر لما وُجد', 'Waiting for the Stores Manager to approve what was found'];
            $workbenchTasks[] = [
                'id' => 'br-tr-short-'.$transfer->id,
                'key' => 'transfer_shortages_to_follow_up',
                'item_id' => $transfer->id,
                'category' => 'transfer',
                'sub_type' => 'transfer_shortage',
                'priority' => 'normal',
                'ref' => $transfer->reference(),
                'time' => $this->formatTime($transfer->updated_at?->toIso8601String(), $timezone),
                'since' => $this->since($transfer->updated_at),
                'image' => $transfer->product_image,
                'quantity' => $transfer->outstandingQuantity(),
                'site_id' => $branch->id,
                'destination' => 'stock-transfers',
                'options' => ['transferId' => $transfer->id],
                'action_type' => 'navigate',
                'action_payload' => ['transfer_id' => $transfer->id],
                'ar' => [
                    'type_label' => 'نقص قيد التحقق',
                    'title' => $title['ar'],
                    'subtitle' => $route['ar'].' · '.$turn,
                    'counterparty' => "إلى {$transfer->toStore?->name}",
                    'cta' => 'متابعة النقص',
                    'destination' => 'إدارة المنتجات · التحويلات',
                ],
                'en' => [
                    'type_label' => 'Shortage Under Review',
                    'title' => $title['en'],
                    'subtitle' => $route['en'].' · '.$turnEn,
                    'counterparty' => "To {$this->englishStoreName($transfer->toStore)}",
                    'cta' => 'Follow Up',
                    'destination' => 'Products Management · Transfers',
                ],
            ];
        }

        foreach ($allocationModels as $allocation) {
            $orderRef = $allocation->productCart?->cart?->order_number ?? (string) $allocation->id;
            $productName = is_array($allocation->productCart?->product_snapshot)
                ? ($allocation->productCart->product_snapshot['name'] ?? $orderRef)
                : $orderRef;
            $pieces = StaffText::count('piece', $allocation->quantity);
            $piecesEn = StaffText::count('piece', $allocation->quantity, 'en');
            $workbenchTasks[] = [
                'id' => 'br-alloc-'.$allocation->id,
                'key' => 'order_allocations_awaiting_handoff',
                'item_id' => $allocation->id,
                'category' => 'fulfillment',
                'sub_type' => 'allocation_handoff',
                'priority' => 'high',
                'ref' => $orderRef,
                'time' => $this->formatTime($allocation->created_at?->toIso8601String(), $timezone),
                'since' => $this->since($allocation->created_at),
                'image' => $allocation->productCart?->product?->image,
                'quantity' => $allocation->quantity,
                'site_id' => $branch->id,
                'destination' => 'order-fulfillment-tasks',
                'options' => ['allocationId' => $allocation->id],
                'action_type' => 'handoff_allocation',
                'action_payload' => [
                    'allocation_id' => $allocation->id,
                    'quantity' => $allocation->quantity,
                ],
                'ar' => [
                    'type_label' => 'تجهيز للأونلاين',
                    'title' => $productName,
                    'subtitle' => "الكمية المحجوزة من مخزون الفرع: {$pieces} · بانتظار التسليم للأونلاين",
                    'counterparty' => 'طلب عميل أونلاين',
                    'cta' => 'تأكيد التسليم',
                    'destination' => 'طلبات التجهيز',
                ],
                'en' => [
                    'type_label' => 'Online Allocation Handoff',
                    'title' => $productName,
                    'subtitle' => "Qty: {$piecesEn} reserved from branch stock · Awaiting handoff to Online",
                    'counterparty' => 'Online Customer Order',
                    'cta' => 'Confirm Handoff',
                    'destination' => 'Fulfillment Tasks',
                ],
            ];
        }

        $todayRefundsCents = $this->cents($siteTreasury['treasury']['online_returns_paid'])
            + $this->cents($siteTreasury['treasury']['pos_returns']);
        [$transfersToSend, $piecesToHandOver] = [$transferQuery->count(), $allocationQuery->count()];

        return [
            'scope' => 'branch',
            'as_of' => $asOf->toIso8601String(),
            'business_date' => $day->date(),
            'tasks' => [
                $this->task('outgoing_transfers_awaiting_dispatch', $transfersToSend, 'stock-transfers', $transferItems->map(fn (StockTransfer $transfer): array => [
                    'id' => $transfer->id,
                    'reference' => $transfer->reference(),
                    'label' => $transfer->product_name,
                    'destination' => 'stock-transfers',
                    'options' => ['transferId' => $transfer->id],
                ])),
                $this->task('branch_settlements_awaiting_receipt', $openSettlements->count(), 'settlements', $settlementItems),
                $this->task('order_allocations_awaiting_handoff', $piecesToHandOver, 'order-fulfillment-tasks', $allocationItems),
            ],
            'metrics' => [
                $this->metric('today_pos_sales', $this->money($todayPosSalesCents / 100), 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $day->date()]]),
                $this->metric('today_return_refunds', $this->money($todayRefundsCents / 100), 'financial-reports', ['tab' => 'returns', 'filters' => ['date' => $day->date()]]),
                $this->metric('current_treasury_balance', $this->money((float) $siteTreasury['treasury']['calculated_balance']), 'financial-reports', ['tab' => 'treasury', 'filters' => ['date' => $day->date()]]),
                $this->metric('branch_receivable', $this->money($this->dueCents($summary) / 100), 'financial-reports', ['tab' => 'settlements', 'filters' => ['date' => $day->date()]]),
            ],
            'workbench' => [
                'role' => 'branch',
                'business_date' => $day->date(),
                'as_of' => $asOf->toIso8601String(),
                'timezone' => $timezone,
                /** @var list<array{
                 *     id: string, key: 'branch_settlements_awaiting_receipt'|'outgoing_transfers_awaiting_dispatch'|'incoming_transfers_awaiting_receipt'|'transfer_shortages_to_follow_up'|'order_allocations_awaiting_handoff',
                 *     item_id: int, category: 'settlement'|'transfer'|'fulfillment',
                 *     sub_type: 'settlement_receipt'|'outgoing_transfer'|'incoming_transfer'|'transfer_shortage'|'allocation_handoff',
                 *     priority: 'high'|'normal', ref: string, time: string, site_id: int,
                 *     destination: 'settlements'|'stock-transfers'|'order-fulfillment-tasks',
                 *     options: array{settlementId?: int, transferId?: int, allocationId?: int},
                 *     action_type: 'confirm_settlement_receipt'|'ship_transfer'|'receive_transfer'|'navigate'|'handoff_allocation',
                 *     action_payload: array{settlement_id?: int, sent_amount?: string, outstanding_amount?: string,
                 *         transfer_id?: int, sent_quantity?: int, allocation_id?: int, quantity?: int},
                 *     ar: array{type_label: string, title: string, subtitle: string, counterparty: string, cta: string, destination: string},
                 *     en: array{type_label: string, title: string, subtitle: string, counterparty: string, cta: string, destination: string}
                 * }> */
                'tasks' => $workbenchTasks,
                'counts' => [
                    'branch_settlements_awaiting_receipt' => $openSettlements->count(),
                    'outgoing_transfers_awaiting_dispatch' => $transfersToSend,
                    'incoming_transfers_awaiting_receipt' => $incomingTransferQuery->count(),
                    'transfer_shortages_to_follow_up' => $shortTransferQuery->count(),
                    'order_allocations_awaiting_handoff' => $piecesToHandOver,
                    // One order is one thing to do, however many of its products wait (#404).
                    'orders_awaiting_handoff' => $ordersToPrepare,
                ],
                /** @var list<int> */
                'handed_over' => $this->handedOver($branch->id),
                'sales_pace' => $this->salesPaceService->compare(null, [$branch->id], $asOf),
                'site' => [
                    'store_id' => $branch->id,
                    'store_name' => $branch->name,
                    'kind' => 'branch',
                    'sales' => [
                        'today_sales' => $this->moneyString($todayPosSalesCents),
                        'orders_count' => $todayPosOrdersCount,
                    ],
                    'treasury' => $siteTreasury['treasury'],
                    'latest_count' => $siteTreasury['latest_count'],
                    'cash_count_status' => $siteTreasury['cash_count_status'],
                    'movements' => $siteTreasury['movements'],
                    'receivables' => $receivables,
                ],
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

        $timezone = BusinessDay::timezone();
        $asOf = CarbonImmutable::now($timezone)->startOfSecond();
        $day = BusinessDay::containing($asOf);
        $start = $day->startUtc();
        $end = $day->endUtc();
        $terminalStatuses = ApiPresenter::orderStatusAliases(ApiPresenter::CLOSED_ORDER_STATUSES);
        // A refused parcel is not a sale, like a cancelled order (#194).
        $nonSalesStatuses = ApiPresenter::orderStatusAliases(['cart', 'cancelled', 'refused']);

        $incomingQuery = OrderItemAllocation::query()
            ->where('fulfillment_status', 'in_transit')
            ->whereHas('productCart.cart', fn ($query) => $query
                ->whereNotNull('status')
                ->whereNotIn('status', $terminalStatuses))
            ->with(['store:id,name,kind', 'productCart.cart:id,order_number', 'productCart:id,cart_id,product_id,product_snapshot', 'productCart.product:id,image'])
            ->orderByRaw('COALESCE(handed_off_at, updated_at)')
            ->oldest('id');
        ['orders' => $ordersArriving, 'allocations' => $incomingModels] = $this->wholeOrders($incomingQuery, self::LISTED);
        $incomingItems = $incomingModels->map(fn (OrderItemAllocation $allocation): array => [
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
            ->with(['productCarts.allocations:id,product_cart_id,fulfillment_status', 'productCarts.product:id,image', 'customer.user:id,first_name,last_name'])
            ->orderByRaw('COALESCE(placed_at, created_at)')
            ->oldest('id');
        $readyOrderModels = $readyOrderQuery->limit(self::LISTED)->get();

        // A piece a source cannot find holds its whole order until the online manager picks another source or cancels.
        $shortageQuery = OrderItemAllocation::query()
            ->where('fulfillment_status', 'shortage')
            ->whereHas('productCart.cart', fn ($query) => $query
                ->whereNotNull('status')
                ->whereNotIn('status', $terminalStatuses))
            ->with(['store:id,name,kind', 'productCart.cart:id,order_number', 'productCart:id,cart_id,product_id,product_snapshot', 'productCart.product:id,image'])
            ->orderByRaw('COALESCE(shortage_reported_at, updated_at)')
            ->oldest('id');
        $shortageModels = $shortageQuery->limit(self::LISTED)->get();
        $readyOrderItems = $readyOrderModels->map(fn (Cart $cart): array => [
            'id' => $cart->id,
            'reference' => $cart->order_number ?? (string) $cart->id,
            'label' => $cart->order_number ?? (string) $cart->id,
            'destination' => 'online-orders',
            'options' => ['orderId' => $cart->id],
        ]);

        // Restock lines wait for the admin alone; the online manager's review page does not list them (#404).
        $requestQuery = ProductRequest::query()
            ->where('status', 'pending')
            ->whereNull('restock_request_id')
            ->with(['store:id,name,kind', 'product:id,name,image'])
            ->oldest()
            ->oldest('id');
        $pendingRequests = $requestQuery->limit(self::LISTED)->get();

        $settlementData = $this->branchSettlementService->onlineIndex($actor);
        $receivablesList = collect($settlementData['branches'])->map(fn (array $branch): array => [
            'store_id' => $branch['id'],
            'store_name' => $branch['name'],
            'receivable_amount' => $this->moneyString($this->cents($branch['receivable_amount'] ?? 0)),
            'available_amount' => $this->moneyString($this->cents($branch['available_amount'] ?? 0)),
            'in_transit_amount' => $this->moneyString($this->cents($branch['in_transit_amount'] ?? 0)),
            'under_review_amount' => $this->moneyString($this->cents($branch['shortage_amount'] ?? 0)),
        ])->values()->all();
        $branchDueCents = collect($settlementData['branches'])->sum(fn (array $branch): int => $this->dueCents($branch));

        $onlineOrdersToday = Cart::query()
            ->whereNotNull('status')
            ->whereNotIn('status', $nonSalesStatuses)
            ->whereRaw('COALESCE(placed_at, created_at) >= ?', [$start->format('Y-m-d H:i:s')])
            ->whereRaw('COALESCE(placed_at, created_at) < ?', [$end->format('Y-m-d H:i:s')])
            ->get(['id', 'total_price_after_coupon']);
        $todayOnlineSalesCents = $this->sumCents($onlineOrdersToday->pluck('total_price_after_coupon'));
        $todayOnlineOrdersCount = $onlineOrdersToday->count();

        $siteTreasury = $this->financialReportService->workbenchSiteTreasury($onlineStore, $asOf);
        $directShippingRefundsCents = $this->cents($siteTreasury['treasury']['direct_shipping_refunds']);
        $directDailyNetSalesCents = $todayOnlineSalesCents - $directShippingRefundsCents;

        $onlineRefundsCents = $this->onlineRefundsCents($day);
        $allRefundsToday = $this->money($onlineRefundsCents / 100);

        $workbenchTasks = [];
        foreach ($shortageModels as $allocation) {
            $orderRef = $allocation->productCart?->cart?->order_number ?? (string) $allocation->id;
            $fromName = $allocation->store?->name ?? '';
            $fromNameEn = $this->englishStoreName($allocation->store);
            $piecesEn = StaffText::count('piece', $allocation->quantity, 'en');
            $onTheWay = $allocation->wentMissingOnTheWay();
            $pieces = StaffText::count('piece', $allocation->quantity, afterPreposition: ! $onTheWay);
            $productName = $allocation->productCart?->product_snapshot['name'] ?? $orderRef;
            $workbenchTasks[] = [
                'id' => 'on-short-'.$allocation->id,
                'key' => 'order_shortages_awaiting_decision',
                'item_id' => $allocation->id,
                'category' => 'shortage',
                'sub_type' => 'allocation_shortage',
                'priority' => 'urgent',
                'ref' => $orderRef,
                'time' => $this->formatTime($this->since($allocation->shortage_reported_at ?? $allocation->updated_at), $timezone),
                'since' => $this->since($allocation->shortage_reported_at ?? $allocation->updated_at),
                'image' => $allocation->productCart?->product?->image,
                'quantity' => $allocation->quantity,
                'site_id' => $onlineStore->id,
                'destination' => 'online-orders',
                'options' => [
                    'orderId' => $allocation->productCart?->cart?->id,
                    'allocationId' => $allocation->id,
                ],
                'action_type' => 'navigate',
                'action_payload' => [
                    'order_id' => $allocation->productCart?->cart?->id,
                    'allocation_id' => $allocation->id,
                ],
                'ar' => [
                    'type_label' => 'نقص في طلب',
                    'title' => $productName,
                    'subtitle' => $onTheWay
                        ? "لم تصل {$pieces} مما سلّمه {$fromName} · الطلب متوقف حتى يصل الباقي أو تختار بديلاً أو تلغيه"
                        : "أبلغ {$fromName} عن نقص {$pieces} · الطلب متوقف حتى تختار بديلاً أو تلغيه",
                    'counterparty' => "من {$fromName}",
                    'cta' => 'حلّ النقص',
                    'destination' => 'طلبات العملاء · الطلبات',
                ],
                'en' => [
                    'type_label' => 'Order Shortage',
                    'title' => $productName,
                    'subtitle' => $onTheWay
                        ? "{$piecesEn} that {$fromNameEn} handed over did not arrive · The order waits until the rest arrives, or you choose another source or cancel it"
                        : "{$fromNameEn} reported {$piecesEn} missing · The order waits until you choose another source or cancel it",
                    'counterparty' => "From {$fromNameEn}",
                    'cta' => 'Resolve Shortage',
                    'destination' => 'Customer Orders · Orders',
                ],
            ];
        }

        foreach ($incomingModels as $allocation) {
            $orderRef = $allocation->productCart?->cart?->order_number ?? (string) $allocation->id;
            $fromName = $allocation->store?->name ?? '';
            $fromNameEn = $this->englishStoreName($allocation->store);
            $pieces = StaffText::count('piece', $allocation->quantity);
            $piecesEn = StaffText::count('piece', $allocation->quantity, 'en');
            $productName = is_array($allocation->productCart?->product_snapshot)
                ? ($allocation->productCart->product_snapshot['name'] ?? $orderRef)
                : $orderRef;
            $workbenchTasks[] = [
                'id' => 'on-inc-'.$allocation->id,
                'key' => 'incoming_allocations_awaiting_receipt',
                'item_id' => $allocation->id,
                'category' => 'incoming',
                'sub_type' => 'incoming_allocation',
                'priority' => 'high',
                'ref' => $orderRef,
                'time' => $this->formatTime($allocation->updated_at?->toIso8601String(), $timezone),
                'since' => $this->since($allocation->handed_off_at ?? $allocation->updated_at),
                'image' => $allocation->productCart?->product?->image,
                'quantity' => $allocation->quantity,
                'site_id' => $onlineStore->id,
                'destination' => 'online-orders',
                'options' => [
                    'orderId' => $allocation->productCart?->cart?->id,
                    'allocationId' => $allocation->id,
                ],
                'action_type' => 'receive_allocation',
                'action_payload' => [
                    'order_id' => $allocation->productCart?->cart?->id,
                    'allocation_id' => $allocation->id,
                    'quantity' => $allocation->quantity,
                ],
                'ar' => [
                    'type_label' => 'قطع واردة للعدّ',
                    'title' => $productName,
                    'subtitle' => "الكمية المرسلة: {$pieces} من {$fromName} · بانتظار العدّ وتأكيد الاستلام",
                    'counterparty' => "من {$fromName}",
                    'cta' => 'عدّ وتأكيد الاستلام',
                    'destination' => 'طلبات العملاء · الطلبات',
                ],
                'en' => [
                    'type_label' => 'Incoming Items to Count',
                    'title' => $productName,
                    'subtitle' => "Sent: {$piecesEn} from {$fromNameEn} · Awaiting count & receipt",
                    'counterparty' => "From {$fromNameEn}",
                    'cta' => 'Count & Confirm',
                    'destination' => 'Customer Orders · Orders',
                ],
            ];
        }

        foreach ($readyOrderModels as $cart) {
            $orderRef = $cart->order_number ?? (string) $cart->id;
            $customerName = ApiPresenter::fullName($cart->customer?->user?->first_name, $cart->customer?->user?->last_name) ?: $orderRef;
            $orderTotal = $this->moneyString($this->cents($cart->total_price_after_coupon));
            $orderTotalText = StaffText::money($orderTotal);
            $products = StaffText::count('product', $cart->productCarts->count());
            $productsEn = StaffText::count('product', $cart->productCarts->count(), 'en');
            $workbenchTasks[] = [
                'id' => 'on-ship-'.$cart->id,
                'key' => 'orders_ready_to_ship',
                'item_id' => $cart->id,
                'category' => 'shipping',
                'sub_type' => 'ready_to_ship',
                'priority' => 'high',
                'ref' => $orderRef,
                'time' => $this->formatTime(($cart->placed_at ?? $cart->created_at)?->toIso8601String(), $timezone),
                'since' => $this->since($cart->placed_at ?? $cart->created_at),
                'image' => $cart->productCarts->first()?->product?->image,
                'quantity' => $cart->productCarts->count(),
                'site_id' => $onlineStore->id,
                'destination' => 'online-orders',
                'options' => ['orderId' => $cart->id],
                'action_type' => 'ship_order',
                'action_payload' => [
                    'order_id' => $cart->id,
                    'max_agreed_shipping_price' => Shipping::MAX_AGREED_SHIPPING_PRICE,
                    'order_total' => $orderTotal,
                ],
                'ar' => [
                    'type_label' => 'جاهز للشحن',
                    'title' => "طلب عميل مكتمل التجميع · {$orderRef}",
                    'subtitle' => "المستلم بالكامل: {$products} · قيمة الطلب {$orderTotalText} · جاهز لتأكيد الشحن",
                    'counterparty' => $customerName,
                    'cta' => 'تأكيد الشحن',
                    'destination' => 'طلبات العملاء · الطلبات',
                ],
                'en' => [
                    'type_label' => 'Ready to Ship',
                    'title' => "Assembled Customer Order · {$orderRef}",
                    'subtitle' => "{$productsEn} fully received · Order total {$orderTotalText} · Ready to dispatch",
                    'counterparty' => $customerName,
                    'cta' => 'Confirm Shipment',
                    'destination' => 'Customer Orders · Orders',
                ],
            ];
        }

        foreach ($pendingRequests as $productRequest) {
            $reqRef = $productRequest->request_number;
            $storeName = $productRequest->store?->name ?? '';
            $storeNameEn = $this->englishStoreName($productRequest->store);
            $proposalName = $productRequest->proposal['name'] ?? $productRequest->product?->name ?? $reqRef;
            $workbenchTasks[] = [
                'id' => 'on-req-'.$productRequest->id,
                'key' => 'product_requests_awaiting_review',
                'item_id' => $productRequest->id,
                'category' => 'review',
                'sub_type' => 'product_request',
                'priority' => 'normal',
                'ref' => $reqRef,
                'time' => $this->formatTime($productRequest->created_at?->toIso8601String(), $timezone),
                'since' => $this->since($productRequest->created_at),
                'image' => $productRequest->product?->image,
                'quantity' => $productRequest->quantity,
                'site_id' => $productRequest->store_id,
                'destination' => 'product-requests',
                'options' => ['requestId' => $productRequest->id],
                'action_type' => 'navigate',
                'action_payload' => ['request_id' => $productRequest->id, 'request_type' => $productRequest->type],
                'ar' => [
                    'type_label' => 'مراجعة طلب منتج',
                    'title' => $proposalName,
                    'subtitle' => "طلب مراجعة من {$storeName}",
                    'counterparty' => $storeName,
                    'cta' => 'مراجعة الطلب',
                    'destination' => 'إدارة المنتجات · مراجعة الطلبات',
                ],
                'en' => [
                    'type_label' => 'Product Request Review',
                    'title' => $proposalName,
                    'subtitle' => "Pending catalog review from {$storeNameEn}",
                    'counterparty' => $storeNameEn,
                    'cta' => 'Review Request',
                    'destination' => 'Products Management · Review Requests',
                ],
            ];
        }

        foreach ($receivablesList as $rec) {
            if ($this->cents($rec['available_amount']) <= 0) {
                continue;
            }
            $availableText = StaffText::money($rec['available_amount']);
            $workbenchTasks[] = [
                'id' => 'on-set-'.$rec['store_id'],
                'key' => 'branch_settlements_available',
                'item_id' => $rec['store_id'],
                'category' => 'settlement',
                'sub_type' => 'send_settlement',
                'priority' => 'normal',
                'ref' => 'SET-'.$rec['store_id'],
                'time' => $asOf->format('H:i'),
                'site_id' => $rec['store_id'],
                'destination' => 'settlements',
                'options' => ['branchStoreId' => $rec['store_id']],
                'action_type' => 'send_settlement',
                'action_payload' => [
                    'branch_store_id' => $rec['store_id'],
                    'branch_name' => $rec['store_name'],
                    'available_amount' => $rec['available_amount'],
                ],
                'ar' => [
                    'type_label' => 'تسديد مستحق فرع',
                    'title' => "مستحق متاح للتسديد لـ {$rec['store_name']}",
                    'subtitle' => "المتاح للتسديد {$availableText} · يُخصم من خزينة الأونلاين عند الدفع الفعلي فقط",
                    'counterparty' => $rec['store_name'],
                    'cta' => 'إرسال دفعة تسديد',
                    'destination' => 'التقارير والإحصائيات · مستحقات الفروع',
                ],
                'en' => [
                    'type_label' => 'Branch Settlement Due',
                    'title' => "Available receivable for {$rec['store_name']}",
                    'subtitle' => "{$availableText} available to settle · Deducts from Online treasury on actual payment only",
                    'counterparty' => $rec['store_name'],
                    'cta' => 'Send Settlement',
                    'destination' => 'Reports & Analytics · Branch Receivables',
                ],
            ];
        }

        [$piecesToReceive, $ordersToShip] = [$incomingQuery->count(), $readyOrderQuery->count()];

        return [
            'scope' => 'online',
            'as_of' => $asOf->toIso8601String(),
            'business_date' => $day->date(),
            'tasks' => [
                $this->task('incoming_allocations_awaiting_receipt', $piecesToReceive, 'online-orders', $incomingItems),
                $this->task('orders_ready_to_ship', $ordersToShip, 'online-orders', $readyOrderItems),
            ],
            'metrics' => [
                $this->metric('today_online_sales', $this->money($todayOnlineSalesCents / 100), 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $day->date()]]),
                $this->metric('today_return_refunds', $allRefundsToday, 'financial-reports', ['tab' => 'returns', 'filters' => ['date' => $day->date()]]),
                $this->metric('current_treasury_balance', $this->money((float) $siteTreasury['treasury']['calculated_balance']), 'financial-reports', ['tab' => 'treasury', 'filters' => ['date' => $day->date()]]),
                $this->metric('branch_receivables', $this->money($branchDueCents / 100), 'financial-reports', ['tab' => 'settlements', 'filters' => ['date' => $day->date()]]),
            ],
            'workbench' => [
                'role' => 'online',
                'business_date' => $day->date(),
                'as_of' => $asOf->toIso8601String(),
                'timezone' => $timezone,
                /** @var list<array{
                 *     id: string, key: 'incoming_allocations_awaiting_receipt'|'orders_ready_to_ship'|'product_requests_awaiting_review'|'branch_settlements_available',
                 *     item_id: int, category: 'incoming'|'shipping'|'review'|'settlement',
                 *     sub_type: 'incoming_allocation'|'ready_to_ship'|'product_request'|'send_settlement',
                 *     priority: 'high'|'normal', ref: string, time: string, site_id: int,
                 *     destination: 'online-orders'|'product-requests'|'settlements',
                 *     options: array{orderId?: int|null, allocationId?: int, requestId?: int, branchStoreId?: int},
                 *     action_type: 'receive_allocation'|'ship_order'|'navigate'|'send_settlement',
                 *     action_payload: array{order_id?: int|null, allocation_id?: int, quantity?: int, max_agreed_shipping_price?: float, order_total?: string,
                 *         request_id?: int, branch_store_id?: int, branch_name?: string, available_amount?: string},
                 *     ar: array{type_label: string, title: string, subtitle: string, counterparty: string, cta: string, destination: string},
                 *     en: array{type_label: string, title: string, subtitle: string, counterparty: string, cta: string, destination: string}
                 * }> */
                'tasks' => $workbenchTasks,
                'counts' => [
                    'order_shortages_awaiting_decision' => $shortageQuery->count(),
                    'incoming_allocations_awaiting_receipt' => $piecesToReceive,
                    'orders_awaiting_receipt' => $ordersArriving,
                    'orders_ready_to_ship' => $ordersToShip,
                    'product_requests_awaiting_review' => $requestQuery->count(),
                    'branch_settlements_available' => collect($workbenchTasks)->where('key', 'branch_settlements_available')->count(),
                ],
                'sales_pace' => $this->salesPaceService->compare($onlineStore->id, [], $asOf),
                'site' => [
                    'store_id' => $onlineStore->id,
                    'store_name' => $onlineStore->name,
                    'kind' => 'online',
                    'sales' => [
                        'today_sales' => $this->moneyString($todayOnlineSalesCents),
                        'orders_count' => $todayOnlineOrdersCount,
                        'direct_shipping_refunds' => $this->moneyString($directShippingRefundsCents),
                        'direct_daily_net_sales' => $this->moneyString($directDailyNetSalesCents),
                        'net_sales' => $this->moneyString($todayOnlineSalesCents - $onlineRefundsCents),
                    ],
                    'treasury' => $siteTreasury['treasury'],
                    'latest_count' => $siteTreasury['latest_count'],
                    'cash_count_status' => $siteTreasury['cash_count_status'],
                    'movements' => $siteTreasury['movements'],
                ],
                'receivables' => $receivablesList,
            ],
        ];
    }

    /** @return array<string, mixed> */
    public function forAdmin(User $actor): array
    {
        abort_unless($actor->type === 'admin', 403);

        $timezone = BusinessDay::timezone();
        $asOf = CarbonImmutable::now($timezone)->startOfSecond();
        $day = BusinessDay::containing($asOf);
        $start = $day->startUtc();
        $end = $day->endUtc();

        $transferQuery = $this->shortTransfers();
        $transferItems = $transferQuery->limit(self::LISTED_FOR_ADMIN)->get();

        $settlementData = $this->branchSettlementService->adminIndex($actor);
        $shortSettlements = collect($settlementData['settlements'])
            ->where('status', 'shortage')
            ->sortBy([['sent_at', 'asc'], ['id', 'asc']])
            ->values();

        // A branch can close after a sale or refund. Keep its activity and outstanding dues.
        $onlineStore = Store::query()
            ->where('system_key', 'online-store')
            ->first();
        $physicalStores = Store::query()
            ->where('kind', 'physical')
            ->orderBy('name')
            ->get();

        $receivableMap = collect($settlementData['branches'])->keyBy('id');

        $onlineOrdersToday = $onlineStore
            ? Cart::query()
                ->whereNotNull('status')
                ->whereNotIn('status', ApiPresenter::orderStatusAliases(['cart', 'cancelled', 'refused']))
                ->whereRaw('COALESCE(placed_at, created_at) >= ?', [$start->format('Y-m-d H:i:s')])
                ->whereRaw('COALESCE(placed_at, created_at) < ?', [$end->format('Y-m-d H:i:s')])
                ->get(['id', 'total_price_after_coupon'])
            : collect();
        $onlineSalesCents = $this->sumCents($onlineOrdersToday->pluck('total_price_after_coupon'));
        $onlineNetCents = $onlineSalesCents - $this->onlineRefundsCents($day);
        $onlineOrdersCount = $onlineOrdersToday->count();

        $posSalesByStore = InStoreSale::query()
            ->whereIn('store_id', $physicalStores->pluck('id'))
            ->where('confirmed_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('confirmed_at', '<', $end->format('Y-m-d H:i:s'))
            ->get(['store_id', 'total'])
            ->groupBy('store_id');

        $workbenchSites = [];
        $legacySites = [];
        $branchSalesCents = 0;
        $branchPosRefundsCents = 0;
        $totalRefundsCents = 0;
        $combinedTreasuryCents = 0;
        $cashAlertCount = 0;
        $onlineDirectRefundsCents = 0;
        $onlinePaidToBranchesCents = 0;
        $cashCountDiscrepancyTasks = [];

        if ($onlineStore) {
            $onlineTreasury = $this->financialReportService->workbenchSiteTreasury($onlineStore, $asOf);
            $onlineDirectRefundsCents = $this->cents($onlineTreasury['treasury']['direct_shipping_refunds']);
            $onlinePaidToBranchesCents = $this->cents($onlineTreasury['treasury']['paid_to_branches_today']);
            $onlineBalanceCents = $this->cents($onlineTreasury['treasury']['calculated_balance']);
            $combinedTreasuryCents += $onlineBalanceCents;
            $totalRefundsCents += $onlineDirectRefundsCents;
            if ($onlineTreasury['cash_count_status']['has_alert']) {
                $cashAlertCount++;
                $cashCountDiscrepancyTasks[] = $this->makeCashCountTask($onlineStore, $onlineTreasury, $timezone);
            }

            $workbenchSites[] = [
                'store_id' => $onlineStore->id,
                'store_name' => $onlineStore->name,
                'kind' => 'online',
                'sales' => [
                    'today_sales' => $this->moneyString($onlineSalesCents),
                    'orders_count' => $onlineOrdersCount,
                    'direct_shipping_refunds' => $this->moneyString($onlineDirectRefundsCents),
                    'direct_daily_net_sales' => $this->moneyString($onlineSalesCents - $onlineDirectRefundsCents),
                    'net_sales' => $this->moneyString($onlineNetCents),
                ],
                'treasury' => $onlineTreasury['treasury'],
                'latest_count' => $onlineTreasury['latest_count'],
                'cash_count_status' => $onlineTreasury['cash_count_status'],
                'movements' => $onlineTreasury['movements'],
                'receivables' => [
                    'receivable_amount' => '0.00',
                    'available_amount' => '0.00',
                    'in_transit_amount' => '0.00',
                    'under_review_amount' => '0.00',
                ],
            ];
            $legacySites[] = [
                'store_id' => $onlineStore->id,
                'store_name' => $onlineStore->name,
                'kind' => 'online',
                'sales_amount' => $this->money($onlineSalesCents / 100),
                'refunds_amount' => $this->money($onlineDirectRefundsCents / 100),
                'treasury_balance' => $this->money($onlineBalanceCents / 100),
                'receivable_amount' => 0.0,
            ];
        }

        $receivablesList = [];
        $totalRecCents = 0;
        $totalDueCents = 0;
        $totalRecAvailCents = 0;
        $totalRecTransitCents = 0;
        $totalRecVerifyCents = 0;

        foreach ($physicalStores as $store) {
            $storeSalesRows = $posSalesByStore->get($store->id, collect());
            $storeSalesCents = $this->sumCents($storeSalesRows->pluck('total'));
            $branchSalesCents += $storeSalesCents;

            $storeTreasury = $this->financialReportService->workbenchSiteTreasury($store, $asOf);
            $storeBalanceCents = $this->cents($storeTreasury['treasury']['calculated_balance']);
            $storeOnlineRefundsCents = $this->cents($storeTreasury['treasury']['online_returns_paid']);
            $storePosRefundsCents = $this->cents($storeTreasury['treasury']['pos_returns']);
            $storeRefundsCents = $storeOnlineRefundsCents + $storePosRefundsCents;

            $branchPosRefundsCents += $storePosRefundsCents;
            $totalRefundsCents += $storeRefundsCents;

            $recRow = $receivableMap->get($store->id, []);
            $recAmountCents = $this->cents($recRow['receivable_amount'] ?? 0);
            $recAvailCents = $this->cents($recRow['available_amount'] ?? 0);
            $recTransitCents = $this->cents($recRow['in_transit_amount'] ?? 0);
            $recVerifyCents = $this->cents($recRow['shortage_amount'] ?? 0);

            $totalRecCents += $recAmountCents;
            $totalDueCents += $this->dueCents($recRow);
            $totalRecAvailCents += $recAvailCents;
            $totalRecTransitCents += $recTransitCents;
            $totalRecVerifyCents += $recVerifyCents;

            $receivablesPayload = [
                /** @var int */
                'store_id' => $store->id,
                /** @var string */
                'store_name' => $store->name,
                'receivable_amount' => $this->moneyString($recAmountCents),
                'available_amount' => $this->moneyString($recAvailCents),
                'in_transit_amount' => $this->moneyString($recTransitCents),
                'under_review_amount' => $this->moneyString($recVerifyCents),
            ];
            $receivablesList[] = $receivablesPayload;

            // Match the all-sites treasury: only active branches can take part in a withdrawal.
            if (! $store->isActive()) {
                continue;
            }

            $combinedTreasuryCents += $storeBalanceCents;

            if ($storeTreasury['cash_count_status']['has_alert']) {
                $cashAlertCount++;
                $cashCountDiscrepancyTasks[] = $this->makeCashCountTask($store, $storeTreasury, $timezone);
            }

            $workbenchSites[] = [
                /** @var int */
                'store_id' => $store->id,
                /** @var string */
                'store_name' => $store->name,
                'kind' => 'branch',
                'sales' => [
                    'today_sales' => $this->moneyString($storeSalesCents),
                    'orders_count' => $storeSalesRows->count(),
                ],
                'treasury' => $storeTreasury['treasury'],
                'latest_count' => $storeTreasury['latest_count'],
                'cash_count_status' => $storeTreasury['cash_count_status'],
                'movements' => $storeTreasury['movements'],
                'receivables' => $receivablesPayload,
            ];
            $legacySites[] = [
                /** @var int */
                'store_id' => $store->id,
                /** @var string */
                'store_name' => $store->name,
                'kind' => 'branch',
                'sales_amount' => $this->money($storeSalesCents / 100),
                'refunds_amount' => $this->money($storeRefundsCents / 100),
                'treasury_balance' => $this->money($storeBalanceCents / 100),
                'receivable_amount' => $this->money($recAmountCents / 100),
            ];
        }

        $requestQuery = ProductRequest::query()
            ->where('status', 'pending')
            ->with(['store:id,name,kind', 'product:id,name,image', 'restockRequest:id'])
            ->oldest()
            ->oldest('id');
        ['requests' => $requestsToReview, 'listed' => $pendingRequests] = $this->wholeRequests($requestQuery, self::LISTED_FOR_ADMIN);

        $warehouseStore = Store::query()->where('system_key', 'central-warehouse')->first();
        $warehouseQuery = $warehouseStore
            ? OrderItemAllocation::query()
                ->where('store_id', $warehouseStore->id)
                ->where('fulfillment_status', 'reserved')
                ->whereHas('productCart.cart', fn ($query) => $query
                    ->whereNotNull('status')
                    ->whereNotIn('status', ['in-progres', 'in_progress', 'cart', 'cancelled', 'canceled', 'ملغي']))
                ->with(['productCart.cart:id,order_number', 'productCart:id,cart_id,product_id,product_snapshot', 'productCart.product:id,image'])
                ->oldest()
                ->oldest('id')
            : null;
        ['orders' => $warehouseOrders, 'allocations' => $warehouseAllocations] = $warehouseQuery
            ? $this->wholeOrders($warehouseQuery, self::LISTED_FOR_ADMIN)
            : ['orders' => 0, 'allocations' => collect()];

        $workbenchTasks = [];
        foreach ($transferItems as $transfer) {
            $fromName = $transfer->fromStore?->name ?? '';
            $toName = $transfer->toStore?->name ?? '';
            $fromNameEn = $this->englishStoreName($transfer->fromStore);
            $toNameEn = $this->englishStoreName($transfer->toStore);
            ['title' => $title, 'route' => $route] = $this->shortTransferText($transfer, forAdmin: true);
            $workbenchTasks[] = [
                'id' => 'ad-tr-'.$transfer->id,
                'key' => 'transfer_differences_awaiting_review',
                'item_id' => $transfer->id,
                'category' => 'intervention',
                'sub_type' => 'transfer_shortage',
                'priority' => 'urgent',
                'ref' => $transfer->reference(),
                'time' => $this->formatTime($transfer->updated_at?->toIso8601String(), $timezone),
                'since' => $this->since($transfer->updated_at),
                'image' => $transfer->product_image,
                'quantity' => $transfer->outstandingQuantity(),
                'site_id' => $transfer->to_store_id,
                'destination' => 'stock-transfers',
                'options' => ['transferId' => $transfer->id],
                'action_type' => 'navigate',
                'action_payload' => ['transfer_id' => $transfer->id],
                'ar' => [
                    'type_label' => 'فرق تحويل مفتوح',
                    'title' => $title['ar'],
                    'subtitle' => $route['ar'],
                    'counterparty' => "{$fromName} · {$toName}",
                    'cta' => 'مراجعة الفرق',
                    'destination' => 'إدارة المنتجات · التحويلات',
                ],
                'en' => [
                    'type_label' => 'Open Transfer Shortage',
                    'title' => $title['en'],
                    'subtitle' => $route['en'],
                    'counterparty' => "{$fromNameEn} · {$toNameEn}",
                    'cta' => 'Review Shortage',
                    'destination' => 'Products Management · Transfers',
                ],
            ];
        }

        foreach ($shortSettlements->take(self::LISTED_FOR_ADMIN) as $settlement) {
            $outstanding = $this->moneyString($this->cents($settlement['outstanding_amount'] ?? 0));
            $sent = $this->moneyString($this->cents($settlement['sent_amount'] ?? 0));
            $received = $this->moneyString($this->cents($settlement['received_amount'] ?? 0));
            $branchName = $settlement['branch']['name'] ?? '';
            $sentText = StaffText::money($sent);
            $receivedText = StaffText::money($received);
            $remainingText = StaffText::money($outstanding);
            $workbenchTasks[] = [
                'id' => 'ad-st-'.$settlement['id'],
                'key' => 'settlements_with_shortfalls',
                'item_id' => $settlement['id'],
                'category' => 'intervention',
                'sub_type' => 'settlement_shortfall',
                'priority' => 'urgent',
                'ref' => $settlement['reference'],
                'time' => $this->formatTime($settlement['sent_at'] ?? null, $timezone),
                'since' => $settlement['sent_at'] ?? null,
                'site_id' => $settlement['branch']['id'] ?? null,
                'destination' => 'branch-settlements',
                'options' => ['settlementId' => $settlement['id']],
                'action_type' => 'resolve_settlement_shortfall',
                'action_payload' => [
                    'settlement_id' => $settlement['id'],
                    'outstanding_amount' => $outstanding,
                    'branch_name' => $branchName,
                ],
                'ar' => [
                    'type_label' => 'نقص دفعة تسديد',
                    'title' => "فرق {$remainingText} قيد التحقق في دفعة {$branchName}",
                    'subtitle' => "أرسل الأونلاين {$sentText} واستلم الفرع {$receivedText} · المتبقي قيد التحقق {$remainingText}",
                    'counterparty' => "الأونلاين · {$branchName}",
                    'cta' => 'تثبيت نتيجة التحقق',
                    'destination' => 'التقارير والإحصائيات · مستحقات الفروع',
                ],
                'en' => [
                    'type_label' => 'Settlement Shortfall',
                    'title' => "{$remainingText} under verification on {$branchName} settlement",
                    'subtitle' => "Online sent {$sentText}, branch counted {$receivedText} · {$remainingText} locked until verification",
                    'counterparty' => "Online · {$branchName}",
                    'cta' => 'Record Verification',
                    'destination' => 'Reports & Analytics · Branch Receivables',
                ],
            ];
        }

        foreach ($cashCountDiscrepancyTasks as $task) {
            $workbenchTasks[] = $task;
        }

        foreach ($pendingRequests as $lines) {
            $productRequest = $lines->first();
            $refill = $productRequest->restockRequest;
            $reqRef = $refill?->request_number ?? $productRequest->request_number;
            $storeName = $productRequest->store?->name ?? '';
            $storeNameEn = $this->englishStoreName($productRequest->store);
            $proposalName = $productRequest->proposal['name'] ?? $productRequest->product?->name ?? $reqRef;
            $workbenchTasks[] = [
                'id' => 'ad-req-'.$productRequest->id,
                'key' => 'product_requests_awaiting_review',
                'item_id' => $productRequest->id,
                'category' => 'operations',
                'sub_type' => 'restock_request',
                'priority' => 'normal',
                'ref' => $reqRef,
                'time' => $this->formatTime($productRequest->created_at?->toIso8601String(), $timezone),
                'since' => $this->since($productRequest->created_at),
                'image' => $productRequest->product?->image,
                'quantity' => $lines->sum('quantity') ?: null,
                'site_id' => $productRequest->store_id,
                'destination' => 'product-requests',
                // The page lists a refill as one request, whatever its number of products.
                'options' => ['requestId' => $refill ? 'restock-'.$refill->id : $productRequest->id],
                'action_type' => 'navigate',
                'action_payload' => ['request_id' => $productRequest->id, 'request_type' => $productRequest->type, 'products_count' => $lines->count()],
                'ar' => [
                    'type_label' => 'طلب منتج / تعبئة',
                    'title' => $proposalName,
                    'subtitle' => "طلب مفتوح من {$storeName}",
                    'counterparty' => $storeName,
                    'cta' => 'مراجعة الطلب',
                    'destination' => 'إدارة المنتجات · مراجعة الطلبات',
                ],
                'en' => [
                    'type_label' => 'Product / Restock Request',
                    'title' => $proposalName,
                    'subtitle' => "Open request from {$storeNameEn}",
                    'counterparty' => $storeNameEn,
                    'cta' => 'Review Request',
                    'destination' => 'Products Management · Review Requests',
                ],
            ];
        }

        foreach ($warehouseAllocations as $allocation) {
            $orderRef = $allocation->productCart?->cart?->order_number ?? (string) $allocation->id;
            $productName = $allocation->productCart?->product_snapshot['name'] ?? $orderRef;
            $pieces = StaffText::count('piece', $allocation->quantity);
            $piecesEn = StaffText::count('piece', $allocation->quantity, 'en');
            $workbenchTasks[] = [
                'id' => 'ad-wh-'.$allocation->id,
                'key' => 'warehouse_allocations_awaiting_handoff',
                'item_id' => $allocation->id,
                'category' => 'operations',
                'sub_type' => 'warehouse_handoff',
                'priority' => 'normal',
                'ref' => 'WH-'.$allocation->id,
                'time' => $this->formatTime($allocation->created_at?->toIso8601String(), $timezone),
                'since' => $this->since($allocation->created_at),
                'image' => $allocation->productCart?->product?->image,
                'quantity' => $allocation->quantity,
                'product_name' => $productName,
                'site_id' => $onlineStore?->id,
                'destination' => 'warehouse-fulfillment',
                'options' => ['allocationId' => $allocation->id],
                'action_type' => 'handoff_warehouse_allocation',
                'action_payload' => [
                    'allocation_id' => $allocation->id,
                    'order_ref' => $orderRef,
                    'quantity' => $allocation->quantity,
                ],
                'ar' => [
                    'type_label' => 'قطع للتجهيز من المستودع',
                    'title' => "تجهيز قطع المستودع المركزي لطلب أونلاين {$orderRef}",
                    'subtitle' => "{$pieces} من منحة المستودع · بانتظار التسليم للأونلاين",
                    'counterparty' => 'المستودع المركزي',
                    'cta' => 'تأكيد التسليم',
                    'destination' => 'طلبات العملاء · تجهيز المستودع',
                ],
                'en' => [
                    'type_label' => 'Warehouse Fulfillment',
                    'title' => "Prepare warehouse share for online order {$orderRef}",
                    'subtitle' => "{$piecesEn} from approved warehouse allowance · Awaiting handoff to Online",
                    'counterparty' => 'Warehouse Share for Online',
                    'cta' => 'Confirm Handoff',
                    'destination' => 'Customer Orders · Warehouse Fulfillment',
                ],
            ];
        }

        $onlineDirectNetCents = $onlineSalesCents - $onlineDirectRefundsCents;
        $transfersToReview = $transferQuery->count();

        return [
            'scope' => 'admin',
            'as_of' => $asOf->toIso8601String(),
            'business_date' => $day->date(),
            'tasks' => [
                $this->task('transfer_differences_awaiting_review', $transfersToReview, 'stock-transfers', $transferItems->map(fn (StockTransfer $transfer): array => [
                    'id' => $transfer->id,
                    'reference' => $transfer->reference(),
                    'label' => $transfer->product_name,
                    'location' => $transfer->fromStore?->name,
                    'destination' => 'stock-transfers',
                    'options' => ['transferId' => $transfer->id],
                ])),
                $this->task('settlements_with_shortfalls', $shortSettlements->count(), 'branch-settlements', $shortSettlements->take(self::LISTED_FOR_ADMIN)->map(fn (array $settlement): array => [
                    'id' => $settlement['id'],
                    'reference' => $settlement['reference'],
                    'label' => $settlement['branch']['name'].' · '.$settlement['reference'],
                    'destination' => 'branch-settlements',
                    'options' => ['settlementId' => $settlement['id']],
                ])),
            ],
            'metrics' => [
                $this->metric('today_online_sales', $this->money($onlineSalesCents / 100), 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $day->date()]]),
                $this->metric('today_branch_pos_sales', $this->money($branchSalesCents / 100), 'financial-reports', ['tab' => 'sales', 'filters' => ['date' => $day->date()]]),
                $this->metric('today_return_refunds', $this->money($totalRefundsCents / 100), 'financial-reports', ['tab' => 'returns', 'filters' => ['date' => $day->date()]]),
                $this->metric('current_treasury_balance', $this->money($combinedTreasuryCents / 100), 'financial-reports', ['tab' => 'treasury', 'filters' => ['date' => $day->date()]]),
                $this->metric('branch_receivables', $this->money($totalDueCents / 100), 'financial-reports', ['tab' => 'settlements', 'filters' => ['date' => $day->date()]]),
            ],
            'sites' => $legacySites,
            'workbench' => [
                'role' => 'admin',
                'business_date' => $day->date(),
                'as_of' => $asOf->toIso8601String(),
                'timezone' => $timezone,
                /** @var list<array{
                 *     id: string, key: 'transfer_differences_awaiting_review'|'settlements_with_shortfalls'|'cash_count_discrepancies'|'product_requests_awaiting_review'|'warehouse_allocations_awaiting_handoff',
                 *     item_id: int, category: 'intervention'|'operations',
                 *     sub_type: 'transfer_shortage'|'settlement_shortfall'|'cash_count'|'restock_request'|'warehouse_handoff',
                 *     priority: 'urgent'|'normal', ref: string, time: string, site_id: int|null,
                 *     destination: 'stock-transfers'|'branch-settlements'|'financial-reports'|'product-requests'|'warehouse-fulfillment',
                 *     options: array{transferId?: int, settlementId?: int, tab?: 'treasury', filters?: array{storeId: int, countId: int|null}, requestId?: int|string, allocationId?: int},
                 *     action_type: 'navigate'|'resolve_settlement_shortfall'|'audit_site'|'handoff_warehouse_allocation',
                 *     action_payload: array{transfer_id?: int, settlement_id?: int, outstanding_amount?: string, branch_name?: string,
                 *         store_id?: int, count_id?: int|null, diff?: string, request_id?: int, request_type?: string, products_count?: int,
                 *         allocation_id?: int, order_ref?: string, quantity?: int},
                 *     ar: array{type_label: string, title: string, subtitle: string, counterparty: string, cta: string, destination: string},
                 *     en: array{type_label: string, title: string, subtitle: string, counterparty: string, cta: string, destination: string}
                 * }> */
                'tasks' => $workbenchTasks,
                'counts' => [
                    'transfer_differences_awaiting_review' => $transfersToReview,
                    'settlements_with_shortfalls' => $shortSettlements->count(),
                    'cash_count_discrepancies' => count($cashCountDiscrepancyTasks),
                    'product_requests_awaiting_review' => $requestsToReview,
                    'warehouse_allocations_awaiting_handoff' => $warehouseQuery?->count() ?? 0,
                    'warehouse_orders_awaiting_handoff' => $warehouseOrders,
                ],
                /** @var list<int> */
                'handed_over' => $this->handedOver($warehouseStore?->id),
                'sales_pace' => $this->salesPaceService->compare($onlineStore?->id, $physicalStores->pluck('id')->all(), $asOf),
                'sites' => $workbenchSites,
                'receivables' => $receivablesList,
                'totals' => [
                    'online_gross_sales' => $this->moneyString($onlineSalesCents),
                    'online_direct_net_sales' => $this->moneyString($onlineDirectNetCents),
                    'online_net_sales' => $this->moneyString($onlineNetCents),
                    'online_direct_shipping_refunds' => $this->moneyString($onlineDirectRefundsCents),
                    'online_paid_to_branches_today' => $this->moneyString($onlinePaidToBranchesCents),
                    'branch_pos_sales' => $this->moneyString($branchSalesCents),
                    'branch_pos_refunds' => $this->moneyString($branchPosRefundsCents),
                    'branch_pos_net_sales' => $this->moneyString($branchSalesCents - $branchPosRefundsCents),
                    'combined_sales' => $this->moneyString($onlineNetCents + $branchSalesCents - $branchPosRefundsCents),
                    'combined_treasury' => $this->moneyString($combinedTreasuryCents),
                    'cash_alert_count' => $cashAlertCount,
                    'total_receivables' => $this->moneyString($totalRecCents),
                    'total_receivable_available' => $this->moneyString($totalRecAvailCents),
                    'total_receivable_in_transit' => $this->moneyString($totalRecTransitCents),
                    'total_receivable_under_review' => $this->moneyString($totalRecVerifyCents),
                ],
            ],
        ];
    }

    /** What was paid back today for online orders, whichever store paid it: the refunds of the sales report's online channel. */
    private function onlineRefundsCents(BusinessDay $day): int
    {
        return $this->cents(-TreasuryMovement::query()
            ->where('movement_type', 'customer_return_refund')
            ->where('posted_at', '>=', $day->startUtc()->format('Y-m-d H:i:s'))
            ->where('posted_at', '<', $day->endUtc()->format('Y-m-d H:i:s'))
            ->where('signed_amount', '<', 0)
            ->sum('signed_amount'));
    }

    /**
     * @param  array<string, mixed>  $siteTreasury
     * @return array<string, mixed>
     */
    private function makeCashCountTask(Store $store, array $siteTreasury, string $timezone): array
    {
        $latest = $siteTreasury['latest_count'];
        $status = $siteTreasury['cash_count_status'];
        // The difference that the count found. What came and went since then is the day's work, not a difference.
        $diff = $status['variance_at_count'];
        $counted = $status['counted_balance'];
        $calculated = $this->moneyString($this->cents($counted) - $this->cents($diff));
        $countedBy = $latest['counted_by'] ?? '';
        $time = $this->formatTime($latest['counted_at'] ?? null, $timezone);
        $clockAr = StaffText::clock($time);
        $clockEn = StaffText::clock($time, 'en');
        $storeNameEn = $this->englishStoreName($store);
        $ref = 'CC-'.str_pad((string) ($latest['id'] ?? $store->id), 4, '0', STR_PAD_LEFT);
        $amount = StaffText::money(ltrim($diff, '-'));
        $short = $this->cents($diff) < 0;
        $varianceAr = $short ? "نقص {$amount}" : "زيادة {$amount}";
        $varianceEn = $short ? "{$amount} shortage" : "{$amount} surplus";
        $calculated = StaffText::money($calculated);
        $counted = StaffText::money($counted);

        return [
            'id' => 'ad-cc-'.($latest['id'] ?? $store->id),
            'key' => 'cash_count_discrepancies',
            'item_id' => $latest['id'] ?? $store->id,
            'category' => 'intervention',
            'sub_type' => 'cash_count',
            'priority' => 'urgent',
            'ref' => $ref,
            'time' => $time,
            'since' => $latest['counted_at'] ?? null,
            'site_id' => $store->id,
            'destination' => 'financial-reports',
            'options' => ['tab' => 'treasury', 'filters' => ['storeId' => $store->id, 'countId' => $latest['id'] ?? null]],
            'action_type' => 'audit_site',
            'action_payload' => [
                'store_id' => $store->id,
                'count_id' => $latest['id'] ?? null,
                'diff' => $diff,
            ],
            'ar' => [
                'type_label' => 'فرق عدّ خزينة',
                'title' => "{$varianceAr} في العدّ الفعلي لخزينة {$store->name}",
                'subtitle' => "الرصيد المحسوب {$calculated} · المعدود فعلياً {$counted} · سجّله {$countedBy} الساعة {$clockAr}",
                'counterparty' => $store->name,
                'cta' => 'تدقيق كشف الخزينة',
                'destination' => 'التقارير والإحصائيات · الخزينة',
            ],
            'en' => [
                'type_label' => 'Cash Count Discrepancy',
                'title' => "{$varianceEn} in {$storeNameEn} physical cash count",
                'subtitle' => "Calculated {$calculated} · Counted {$counted} · Recorded by {$countedBy} at {$clockEn}",
                'counterparty' => $storeNameEn,
                'cta' => 'Audit Treasury Ledger',
                'destination' => 'Reports & Analytics · Treasury',
            ],
        ];
    }

    /** @param Collection<int, array<string, mixed>> $items
     * @scramble-return array{key: string, count: int, destination: string, items: list<array{
     *     id: int, reference: string, label: string, destination: string, options: array<string, int>, location?: string
     * }>}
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
     *
     * @scramble-return array{key: string, amount: float, destination: string, options: array{tab: string, filters: array{date: string}}}
     */
    private function metric(string $key, float $amount, string $destination, array $options): array
    {
        return compact('key', 'amount', 'destination') + ['options' => $options];
    }

    private function money(float|string|int $amount): float
    {
        return round((float) $amount, 2);
    }

    /** @return Builder<StockTransfer> every transfer whose missing pieces nobody has settled, the one that waits longest first */
    private function shortTransfers(): Builder
    {
        return StockTransfer::query()
            ->where('status', 'shortage')
            ->with(['fromStore:id,name,kind', 'toStore:id,name,kind', 'orderPiece.productCart.cart'])
            ->oldest('updated_at')
            ->oldest('id');
    }

    /**
     * What is missing and on which way. A branch knows its own name. Pieces that a place could not find for an order were
     * sent nowhere (ADR 0064), so their row names the order.
     *
     * @return array{title: array{ar: string, en: string}, route: array{ar: string, en: string}}
     */
    private function shortTransferText(StockTransfer $transfer, bool $forAdmin = false): array
    {
        $missing = $transfer->outstandingQuantity();
        $pieces = ['ar' => StaffText::count('piece', $missing), 'en' => StaffText::count('piece', $missing, 'en')];
        [$from, $to] = [$transfer->fromStore, $transfer->toStore];
        if ($transfer->neverLeft()) {
            $order = ApiPresenter::orderNumber($transfer->orderPiece->productCart->cart);

            return [
                'title' => [
                    'ar' => "نقص في {$transfer->product_name}: {$pieces['ar']}",
                    'en' => "{$transfer->product_name} is short: {$pieces['en']}",
                ],
                'route' => $forAdmin
                    ? ['ar' => "{$from?->name} · للطلب {$order} · لم تُرسل", 'en' => "{$this->englishStoreName($from)} · For order {$order} · Not sent"]
                    : ['ar' => "للطلب {$order}", 'en' => "For order {$order}"],
            ];
        }

        $counted = [
            'ar' => "المرسل {$transfer->quantity} والمستلم {$transfer->received_quantity}",
            'en' => "Sent {$transfer->quantity}, received {$transfer->received_quantity}",
        ];

        return [
            'title' => [
                'ar' => "نقص في تحويل {$transfer->product_name}: {$pieces['ar']}",
                'en' => "Shortage on {$transfer->product_name}: {$pieces['en']}",
            ],
            'route' => $forAdmin
                ? ['ar' => "{$from?->name} ← {$to?->name} · {$counted['ar']}", 'en' => "{$this->englishStoreName($from)} → {$this->englishStoreName($to)} · {$counted['en']}"]
                : ['ar' => "إلى {$to?->name} · {$counted['ar']}", 'en' => "To {$this->englishStoreName($to)} · {$counted['en']}"],
        ];
    }

    /**
     * The name of a store in an English line (#243): a store has one stored name, in Arabic for the two
     * system locations, so those are named by their kind; a branch keeps its stored name.
     */
    private function englishStoreName(?Store $store): string
    {
        return match ($store?->kind) {
            'online' => 'Online Store',
            'warehouse' => 'Central Warehouse',
            default => $store?->name ?? '',
        };
    }

    /**
     * What a place handed over and can still take back: the online store has not received it yet (ADR 0064). A home shows
     * «تراجع» by it on the rows that were just pressed. It is no work that waits, so no list and no count has it.
     *
     * @return list<int>
     */
    private function handedOver(?int $storeId): array
    {
        return OrderItemAllocation::query()->where('store_id', $storeId)->where('fulfillment_status', 'in_transit')->oldest('id')->pluck('id')->all();
    }

    /**
     * The products at the head of a list, with their orders whole: an order never stands half on a home (#404).
     * The order that waited longest comes first, so the list can go past `$listed` to finish its last order.
     *
     * @param  Builder<OrderItemAllocation>  $query  in the order in which its products wait
     * @return array{orders: int, allocations: Collection<int, OrderItemAllocation>}
     */
    private function wholeOrders(Builder $query, int $listed): array
    {
        $orders = (clone $query)->withoutEagerLoads()
            ->select('order_item_allocations.id')
            ->addSelect(['cart_id' => ProductCart::query()->select('cart_id')->whereColumn('product_carts.id', 'order_item_allocations.product_cart_id')])
            ->get()
            ->groupBy('cart_id');
        $places = [];
        foreach ($orders as $products) {
            if (count($places) >= $listed) {
                break;
            }
            foreach ($products as $product) {
                $places[$product->id] = count($places);
            }
        }

        return [
            'orders' => $orders->count(),
            'allocations' => (clone $query)->whereKey(array_keys($places))->get()
                ->sortBy(fn (OrderItemAllocation $allocation): int => $places[$allocation->id])
                ->values(),
        ];
    }

    /**
     * The requests at the head of a list as the review page lists them: a restock request is one, with all of its products (#404).
     *
     * @param  Builder<ProductRequest>  $query  the one that waits longest first
     * @return array{requests: int, listed: Collection<int, Collection<int, ProductRequest>>}
     */
    private function wholeRequests(Builder $query, int $listed): array
    {
        $thingOf = fn (ProductRequest $line): string => $line->restock_request_id ? "refill-{$line->restock_request_id}" : "request-{$line->id}";
        $requests = (clone $query)->withoutEagerLoads()->get(['id', 'restock_request_id'])->groupBy($thingOf);
        $shown = $requests->take($listed)->flatten(1)->pluck('id');

        return [
            'requests' => $requests->count(),
            'listed' => (clone $query)->whereKey($shown)->get()->groupBy($thingOf)->values(),
        ];
    }

    /** The full moment behind a task's clock time, for its age: a clock alone hides that it is days old. */
    private function since(mixed $moment): ?string
    {
        return $moment ? CarbonImmutable::parse($moment)->toIso8601String() : null;
    }

    private function formatTime(?string $iso, string $timezone): string
    {
        if (! $iso) {
            return '';
        }

        return CarbonImmutable::parse($iso)->setTimezone($timezone)->format('H:i');
    }

    /** @param Collection<int, mixed> $values */
    private function sumCents(Collection $values): int
    {
        return $values->sum(fn ($value): int => $this->cents($value));
    }

    /**
     * What the online store still owes a branch («المستحق»), as the frontends' branchDueCents shows it: the
     * settlement receivable less the money already on its way, floored at zero. An under-review shortfall
     * stays owed. The receivable fields themselves stay the raw ledger values.
     *
     * @param  array<string, mixed>  $balances
     */
    private function dueCents(array $balances): int
    {
        return max(0, $this->cents($balances['receivable_amount'] ?? 0) - $this->cents($balances['in_transit_amount'] ?? 0));
    }

    private function cents(int|float|string|null $amount): int
    {
        $value = trim((string) ($amount ?? '0'));
        if (! preg_match('/^(-?)(\d+)(?:\.(\d+))?$/', $value, $matches)) {
            return (int) round(((float) $amount) * 100);
        }
        $fraction = substr(str_pad($matches[3] ?? '', 2, '0'), 0, 2);
        $cents = ((int) $matches[2] * 100) + (int) $fraction;

        return ($matches[1] ?? '') === '-' ? -$cents : $cents;
    }

    private function moneyString(int $cents): string
    {
        $sign = $cents < 0 ? '-' : '';
        $absolute = abs($cents);

        return $sign.intdiv($absolute, 100).'.'.str_pad((string) ($absolute % 100), 2, '0', STR_PAD_LEFT);
    }
}

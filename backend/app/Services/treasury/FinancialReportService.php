<?php

namespace App\Services\treasury;

use App\Http\Resources\Treasury\ActiveVarianceAdjustmentResource;
use App\Http\Resources\Treasury\CashCountResource;
use App\Http\Resources\Treasury\CashSiteResource;
use App\Http\Resources\Treasury\ManagementDepositResource;
use App\Http\Resources\Treasury\ManagementSpendingResource;
use App\Http\Resources\Treasury\MovementReversalResource;
use App\Http\Resources\Treasury\ReportedSettlementResource;
use App\Http\Resources\Treasury\SiteCashFundingResource;
use App\Http\Resources\Treasury\TreasuryMovementResource;
use App\Http\Resources\Treasury\TreasuryWithdrawalResource;
use App\Http\Resources\Treasury\VarianceAdjustmentResource;
use App\Http\Resources\Treasury\WorkbenchMovementResource;
use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Models\Cart;
use App\Models\CustomerReturnVisit;
use App\Models\InStoreSale;
use App\Models\InStoreSaleItem;
use App\Models\InStoreSaleReturn;
use App\Models\ManagementTreasury;
use App\Models\ManagementTreasuryDeposit;
use App\Models\ManagementTreasurySpending;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreExpense;
use App\Models\StoreExpenseCorrection;
use App\Models\SystemNotification;
use App\Models\TreasuryCashCount;
use App\Models\TreasuryFunding;
use App\Models\TreasuryMovement;
use App\Models\TreasuryMovementReversal;
use App\Models\TreasuryVarianceAdjustment;
use App\Models\TreasuryWithdrawal;
use App\Models\User;
use App\Models\VendorInvoice;
use App\Models\VendorInvoicePayment;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\Money;
use App\Support\StaffNotificationKind;
use App\Support\StaffText;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class FinancialReportService
{
    /**
     * Site-account legs of management treasury operations. The workbench statement keeps them
     * out of its site and online sections and shows them in a conditional management section (#95).
     */
    private const SITE_MANAGEMENT_MOVEMENT_TYPES = ['treasury_withdrawal', 'site_cash_funding', 'treasury_variance_adjustment', 'treasury_movement_reversal'];

    /**
     * The operation records behind treasury movements, keyed by movement source_type, with the
     * column that names the site account each one moved (null for management-only operations).
     * Reversals target exactly these operations; the reversal record itself is not reversible.
     */
    private const OPERATION_SOURCES = [
        'treasury_withdrawal' => [TreasuryWithdrawal::class, 'source_store_id'],
        'site_cash_funding' => [TreasuryFunding::class, 'destination_store_id'],
        'management_treasury_spending' => [ManagementTreasurySpending::class, null],
        'management_treasury_deposit' => [ManagementTreasuryDeposit::class, null],
        'treasury_variance_adjustment' => [TreasuryVarianceAdjustment::class, 'store_id'],
    ];

    /** What the log of the management treasury reads: the record behind a movement, its store and who recorded it. */
    private const LEDGER_RECORDS = [
        'treasury_withdrawal' => ['model' => TreasuryWithdrawal::class, 'store' => 'sourceStore', 'by' => 'withdrawnBy'],
        'management_treasury_spending' => ['model' => ManagementTreasurySpending::class, 'store' => null, 'by' => 'spentBy'],
        'management_treasury_deposit' => ['model' => ManagementTreasuryDeposit::class, 'store' => null, 'by' => 'depositedBy'],
        'site_cash_funding' => ['model' => TreasuryFunding::class, 'store' => 'destinationStore', 'by' => 'fundedBy'],
        'treasury_movement_reversal' => ['model' => TreasuryMovementReversal::class, 'store' => 'store', 'by' => 'reversedBy'],
    ];

    /** @return array<string, mixed> */
    public function report(User $actor, ?string $from, ?string $to, ?int $storeId = null): array
    {
        $settlementBalancesAsOf = CarbonImmutable::now()->startOfSecond();
        $today = BusinessDay::containing($settlementBalancesAsOf)->date();
        $from ??= $today;
        $to ??= $today;
        $this->assertDateRange($from, $to);
        $start = BusinessDay::fromDate($from)->startUtc();
        $endExclusive = BusinessDay::fromDate($to)->endUtc();
        [$onlineStore, $assignedStore] = $this->actorStores($actor);
        $selectedStore = $actor->type === 'admin' && $storeId !== null
            ? Store::query()->findOrFail($storeId)
            : $assignedStore;

        $includeOnlineSales = $actor->type === 'admin'
            ? ($selectedStore === null || $selectedStore->system_key === 'online-store')
            : $actor->type === 'online-manager';
        $includePosSales = $actor->type === 'admin'
            ? ($selectedStore === null || $selectedStore->kind === 'physical')
            : $actor->type === 'store-manager';
        $refundStoreId = $selectedStore?->kind === 'physical' ? $selectedStore->id : null;

        $onlineOrders = collect();
        if ($includeOnlineSales) {
            $onlineOrders = Cart::query()->onlineSalesBetween($start, $endExclusive)
                ->orderByRaw('COALESCE(placed_at, created_at)')->get();
        }

        $posQuery = InStoreSale::query()
            ->with('store:id,name,kind')
            ->where('confirmed_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('confirmed_at', '<', $endExclusive->format('Y-m-d H:i:s'));
        if ($includePosSales && $selectedStore?->kind === 'physical') {
            $posQuery->where('store_id', $selectedStore->id);
        } elseif (! $includePosSales) {
            $posQuery->whereRaw('1 = 0');
        }
        $posSales = $posQuery->orderBy('confirmed_at')->get();

        $refundQuery = TreasuryMovement::query()
            ->with(['store:id,name,kind', 'recordedBy:id,first_name,last_name'])
            ->whereIn('movement_type', $includePosSales ? ['customer_return_refund', 'pos_return_refund'] : ['customer_return_refund'])
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<', $endExclusive->format('Y-m-d H:i:s'));
        if ($refundStoreId !== null) {
            $refundQuery->where('store_id', $refundStoreId);
        }
        $refundMovements = $refundQuery->orderBy('posted_at')->get();
        $returnVisits = CustomerReturnVisit::query()->with('order:id,order_number')
            ->whereIn('id', $refundMovements->where('source_type', 'customer_return')->pluck('source_id')->all())
            ->get()->keyBy('id');
        $onlineSalesCents = $onlineOrders->sum(fn (Cart $cart): int => $this->cents($cart->total_price_after_coupon));
        $posSalesCents = $posSales->sum(fn (InStoreSale $sale): int => $this->cents($sale->total));
        $invoices = InStoreSaleReturn::invoicesForRefunds($refundMovements);
        $outflow = fn (TreasuryMovement $movement): int => abs($this->cents($movement->signed_amount));
        $refundCents = $refundMovements->where('movement_type', 'customer_return_refund')->sum($outflow);
        $posRefundCents = $refundMovements->where('movement_type', 'pos_return_refund')->sum($outflow);
        $refunds = $refundMovements->map(fn (TreasuryMovement $movement): array => [
            'id' => $movement->source_id,
            'channel' => $movement->movement_type === 'pos_return_refund' ? 'in_store' : 'online',
            /** @var string|null */
            'order_number' => $movement->source_type === 'customer_return' ? $returnVisits->get($movement->source_id)?->order?->order_number : null,
            'reference' => $invoices->get($movement->id),
            'amount' => $this->money(abs($this->cents($movement->signed_amount))),
            'business_date' => BusinessDay::containing($movement->posted_at)->date(),
            'refunded_at' => $movement->posted_at?->toIso8601String(),
            'store' => ApiPresenter::storeRef($movement->store),
            'recorded_by' => ApiPresenter::fullName($movement->recordedBy?->first_name, $movement->recordedBy?->last_name),
        ])->all();

        $sales = collect();
        foreach ($onlineOrders as $cart) {
            $sales->push([
                /** @var int */
                'id' => $cart->id,
                'channel' => 'online',
                /** @var string|null */
                'reference' => $cart->order_number,
                'amount' => $this->money($this->cents($cart->total_price_after_coupon)),
                'business_date' => BusinessDay::containing($cart->placed_at ?? $cart->created_at)->date(),
                'sold_at' => ($cart->placed_at ?? $cart->created_at)?->toIso8601String(),
                'store' => ApiPresenter::storeRef($onlineStore),
            ]);
        }
        foreach ($posSales as $sale) {
            $sales->push([
                /** @var int */
                'id' => $sale->id,
                'channel' => 'in_store',
                /** @var string */
                'reference' => $sale->invoiceNumber(),
                'amount' => $this->money($this->cents($sale->total)),
                'business_date' => BusinessDay::containing($sale->confirmed_at)->date(),
                'sold_at' => $sale->confirmed_at?->toIso8601String(),
                'store' => ApiPresenter::storeRef($sale->store),
            ]);
        }

        [$receivables, $settlements] = $this->settlementData($actor, $selectedStore, $start, $endExclusive, $settlementBalancesAsOf);

        return [
            /** @var array{from: string, to: string, today: string, timezone: string} */
            'period' => ['from' => $from, 'to' => $to, 'today' => $today, 'timezone' => BusinessDay::timezone()],
            'sales_by_channel' => [
                'online' => [
                    'sales_amount' => $includeOnlineSales ? $this->money($onlineSalesCents) : null,
                    'refunds_amount' => $this->money($refundCents),
                    'net_amount' => $includeOnlineSales ? $this->money($onlineSalesCents - $refundCents) : null,
                ],
                'in_store' => [
                    'sales_amount' => $includePosSales ? $this->money($posSalesCents) : null,
                    'refunds_amount' => $this->money($posRefundCents),
                    'net_amount' => $includePosSales ? $this->money($posSalesCents - $posRefundCents) : null,
                ],
            ],
            'overview' => (new SalesOverviewService)->between($from, $to, $settlementBalancesAsOf, $onlineStore, $selectedStore, $includeOnlineSales, $includePosSales, bySite: $actor->type === 'admin' && $selectedStore === null),
            'sales' => $sales->sortBy('sold_at')->values()->all(),
            ...($actor->type === 'admin' ? ['top_products' => $this->topProducts($onlineOrders, $posSales)] : []),
            'returns' => $refunds,
            'settlements' => $settlements,
            'receivables' => $receivables,
            'settlement_balances_as_of' => $settlementBalancesAsOf->toIso8601String(),
            'expenses' => $this->expenses($selectedStore, $start, $endExclusive),
        ];
    }

    /**
     * Rank units from exactly the sales included above, independent of the product's source store.
     *
     * @scramble-return list<array{id: int, name: string, english_name: string|null, sold_count: int}>
     */
    private function topProducts(Collection $onlineOrders, Collection $posSales): array
    {
        $online = ProductCart::query()->whereIntegerInRaw('cart_id', $onlineOrders->pluck('id'))
            ->selectRaw('product_id, count as units');
        $physical = InStoreSaleItem::query()->whereIntegerInRaw('in_store_sale_id', $posSales->pluck('id'))
            ->selectRaw('product_id, quantity as units');
        $units = DB::query()->fromSub($online->unionAll($physical), 'lines')
            ->selectRaw('product_id, SUM(units) as sold_count')
            ->groupBy('product_id');

        return Product::query()->joinSub($units, 'sales', 'products.id', '=', 'sales.product_id')
            ->orderByDesc('sold_count')->orderBy('products.id')->limit(10)
            ->get(['products.*', 'sales.sold_count'])
            ->map(fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'english_name' => $product->english_name,
                'sold_count' => (int) $product->sold_count,
            ])->all();
    }

    /** @return array<string, mixed> */
    public function treasury(User $actor, ?string $date, ?int $storeId = null): array
    {
        $now = CarbonImmutable::now()->startOfSecond();
        $today = BusinessDay::containing($now)->date();
        $date ??= $today;
        $this->assertDate($date);
        $day = BusinessDay::fromDate($date);
        $asOf = $date === $today ? $now : $day->endUtc()->subSecond();
        [$onlineStore, $assignedStore] = $this->actorStores($actor);
        if ($actor->type === 'admin') {
            if ($storeId !== null) {
                return $this->dailyTreasury(Store::query()->findOrFail($storeId), $day, $asOf);
            }

            return [
                /** @var string */
                'date' => $date,
                'timezone' => BusinessDay::timezone(),
                'sites' => Store::query()->active()->orderBy('id')->get()
                    ->map(fn (Store $store): array => $this->dailyTreasury($store, $day, $asOf))
                    ->all(),
            ];
        }

        return $this->dailyTreasury($assignedStore ?? $onlineStore, $day, $asOf);
    }

    /** @return array<string, mixed> */
    public function recordCount(User $actor, string $actualAmount, string $expectedBalance): array
    {
        [, $store] = $this->actorStores($actor);
        if (! $store) {
            throw new HttpException(403, 'An assigned store is required to record a cash count.');
        }

        $actualCents = $this->cents($actualAmount);
        $expectedCents = $this->cents($expectedBalance);
        $count = DB::transaction(function () use ($actor, $store, $actualCents, $expectedCents): TreasuryCashCount {
            $lockedStore = Store::query()->whereKey($store->id)->lockForUpdate()->firstOrFail();
            $countedAt = CarbonImmutable::now()->startOfSecond();
            $currentCents = $this->balanceThrough($lockedStore->id, $countedAt);
            if ($currentCents !== $expectedCents) {
                throw new HttpException(409, 'The treasury balance changed. Refresh the report before counting again.');
            }

            $varianceCents = $actualCents - $currentCents;
            $count = TreasuryCashCount::query()->create([
                'store_id' => $lockedStore->id,
                'actual_amount' => $this->money($actualCents),
                'calculated_amount' => $this->money($currentCents),
                'variance_amount' => $this->money($varianceCents),
                'counted_by_user_id' => $actor->id,
                'counted_at' => $countedAt,
            ]);

            if ($varianceCents !== 0) {
                $this->notifyCashCountVariance($lockedStore, $count->id, $varianceCents);
            }

            return $count;
        }, attempts: 3);

        return ['count' => CashCountResource::make($count->load(['store:id,name,kind', 'countedBy:id,first_name,last_name']))->resolve(), 'notification_created' => $actualCents !== $this->cents($count->calculated_amount)];
    }

    /** @param array<string, mixed> $data
     * @return array{count: array<string, mixed>, replayed: bool}
     *
     * @scramble-return array{count: CashCountResource, replayed: bool}
     */
    public function recordManagementCount(User $actor, array $data): array
    {
        $this->ensureAdmin($actor, 'record a site cash count');
        $storeId = (int) $data['store_id'];
        $actualCents = $this->cents((string) $data['actual_amount']);
        $expectedCents = $this->cents((string) $data['expected_balance']);
        $idempotencyKey = trim((string) $data['idempotency_key']);
        $fingerprint = hash('sha256', json_encode([
            'store_id' => $storeId,
            'actual_amount' => $this->money($actualCents),
            'expected_balance' => $this->money($expectedCents),
            'counted_by_user_id' => $actor->id,
        ], JSON_THROW_ON_ERROR));

        $replay = $this->replayer('count', 'a different treasury cash count', $fingerprint, fn (TreasuryCashCount $count): array => CashCountResource::make($count->loadMissing(['store:id,name,kind', 'countedBy:id,first_name,last_name']))->resolve());
        if ($replayed = $this->replayExisting(TreasuryCashCount::class, $idempotencyKey, $replay)) {
            return $replayed;
        }

        $sourceStore = Store::query()->find($storeId);
        if (! $sourceStore || ! $this->isCashSite($sourceStore) || ApiPresenter::normalizeStoreStatus($sourceStore->status) !== 'active') {
            throw ValidationException::withMessages([
                'store_id' => 'Choose an active physical store or the online store COD cash account.',
            ]);
        }

        return $this->writeOnce(TreasuryCashCount::class, $idempotencyKey, $replay, function () use ($actor, $sourceStore, $actualCents, $expectedCents, $idempotencyKey, $fingerprint, $replay): array {
            $lockedStore = $this->lockStoresInOrder([$sourceStore->id])->get($sourceStore->id);
            if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                throw ValidationException::withMessages([
                    'store_id' => 'Choose an active physical store or the online store COD cash account.',
                ]);
            }

            if ($replayed = $this->replayExisting(TreasuryCashCount::class, $idempotencyKey, $replay, lock: true)) {
                return $replayed;
            }

            $countedAt = CarbonImmutable::now()->startOfSecond();
            $currentCents = $this->balanceThrough($lockedStore->id, $countedAt);
            if ($currentCents !== $expectedCents) {
                throw new HttpException(409, 'The treasury balance changed. Refresh it before recording a cash count.');
            }

            $count = TreasuryCashCount::query()->create([
                'store_id' => $lockedStore->id,
                'actual_amount' => $this->money($actualCents),
                'calculated_amount' => $this->money($currentCents),
                'variance_amount' => $this->money($actualCents - $currentCents),
                'counted_by_user_id' => $actor->id,
                'counted_at' => $countedAt,
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => $fingerprint,
            ]);
            if ($actualCents !== $currentCents) {
                $this->notifyCashCountVariance($lockedStore, $count->id, $actualCents - $currentCents);
            }

            return [
                'count' => CashCountResource::make($count->load(['store:id,name,kind', 'countedBy:id,first_name,last_name']))->resolve(),
                'replayed' => false,
            ];
        });
    }

    /** @param array<string, mixed> $data
     * @return array{adjustment: array<string, mixed>, replayed: bool}
     *
     * @scramble-return array{adjustment: VarianceAdjustmentResource, replayed: bool}
     */
    public function adjustTreasuryVariance(User $actor, array $data): array
    {
        $this->ensureAdmin($actor, 'adjust a treasury variance');
        $countId = (int) $data['count_id'];
        $expectedCents = $this->cents((string) $data['expected_balance']);
        $reason = trim((string) $data['reason']);
        $idempotencyKey = trim((string) $data['idempotency_key']);
        if ($reason === '') {
            throw ValidationException::withMessages(['reason' => 'A reason is required to adjust a treasury variance.']);
        }
        $fingerprint = hash('sha256', json_encode([
            'count_id' => $countId,
            'expected_balance' => $this->money($expectedCents),
            'reason' => $reason,
            'adjusted_by_user_id' => $actor->id,
        ], JSON_THROW_ON_ERROR));

        $replay = $this->replayer('adjustment', 'a different treasury variance adjustment', $fingerprint, fn (TreasuryVarianceAdjustment $adjustment): array => VarianceAdjustmentResource::make($adjustment->loadMissing(['cashCount.store:id,name,kind', 'adjustedBy:id,first_name,last_name']))->resolve());
        if ($replayed = $this->replayExisting(TreasuryVarianceAdjustment::class, $idempotencyKey, $replay)) {
            return $replayed;
        }

        $count = TreasuryCashCount::query()->find($countId);
        if (! $count) {
            throw ValidationException::withMessages(['count_id' => 'Choose an existing cash count.']);
        }
        $store = Store::query()->find($count->store_id);
        if (! $store || ! $this->isCashSite($store) || ApiPresenter::normalizeStoreStatus($store->status) !== 'active') {
            throw ValidationException::withMessages(['count_id' => 'The cash count must belong to an active selling site.']);
        }

        return $this->writeOnce(TreasuryVarianceAdjustment::class, $idempotencyKey, $replay, function () use ($actor, $countId, $store, $expectedCents, $reason, $idempotencyKey, $fingerprint, $replay): array {
            $lockedStore = $this->lockStoresInOrder([$store->id])->get($store->id);
            if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                throw ValidationException::withMessages(['count_id' => 'The cash count must belong to an active selling site.']);
            }
            $count = TreasuryCashCount::query()->whereKey($countId)->lockForUpdate()->firstOrFail();
            if ($replayed = $this->replayExisting(TreasuryVarianceAdjustment::class, $idempotencyKey, $replay, lock: true)) {
                return $replayed;
            }

            if ((int) $count->store_id !== $lockedStore->id) {
                throw ValidationException::withMessages(['count_id' => 'The cash count belongs to another site.']);
            }
            $latestCount = $this->latestCountQuery($lockedStore->id, CarbonImmutable::now()->format('Y-m-d H:i:s'))
                ->lockForUpdate()->first();
            if (! $latestCount || $latestCount->id !== $count->id) {
                throw new HttpException(409, 'Only the latest cash count can be adjusted.');
            }

            $previousAdjustment = TreasuryVarianceAdjustment::query()
                ->where('treasury_cash_count_id', $count->id)
                ->orderByDesc('id')->lockForUpdate()->first();
            if ($previousAdjustment) {
                $wasReversed = TreasuryMovementReversal::query()
                    ->where('original_source_type', 'treasury_variance_adjustment')
                    ->where('original_source_id', $previousAdjustment->id)
                    ->exists();
                if (! $wasReversed) {
                    throw new HttpException(409, 'This cash count variance has already been adjusted.');
                }
            }

            $varianceCents = $this->cents($count->variance_amount);
            if ($varianceCents === 0) {
                throw ValidationException::withMessages(['count_id' => 'A matching cash count has no variance to adjust.']);
            }
            $balanceBefore = $this->balanceCentsForStore($lockedStore->id);
            if ($balanceBefore !== $expectedCents) {
                throw new HttpException(409, 'The site treasury balance changed. Refresh it before confirming the variance adjustment.');
            }
            $balanceAfter = $balanceBefore + $varianceCents;
            if ($balanceAfter < 0) {
                throw ValidationException::withMessages(['count_id' => 'The adjustment would make the site treasury balance negative.']);
            }

            $postedAt = CarbonImmutable::now()->startOfSecond();
            $adjustment = TreasuryVarianceAdjustment::query()->create([
                'store_id' => $lockedStore->id,
                'treasury_cash_count_id' => $count->id,
                'adjusted_by_user_id' => $actor->id,
                'variance_amount' => $this->money($varianceCents),
                'expected_balance' => $this->money($expectedCents),
                'site_balance_before' => $this->money($balanceBefore),
                'site_balance_after' => $this->money($balanceAfter),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => $fingerprint,
                'reason' => $reason,
                'posted_at' => $postedAt,
            ]);
            $adjustment->forceFill(['reference' => 'VA-'.str_pad((string) $adjustment->id, 8, '0', STR_PAD_LEFT)])->save();
            TreasuryMovement::query()->create([
                'store_id' => $lockedStore->id,
                'movement_type' => 'treasury_variance_adjustment',
                'source_type' => 'treasury_variance_adjustment',
                'source_id' => $adjustment->id,
                'signed_amount' => $this->money($varianceCents),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $postedAt,
            ]);
            $this->notifySite(
                StaffNotificationKind::VarianceAdjustment,
                [...$this->siteOperationValues($lockedStore, $actor, $adjustment->reference, $varianceCents, $balanceAfter), 'reason' => $reason],
                $lockedStore,
                'تسوية فرق جرد الخزينة',
                sprintf('سجّل %s تسوية فرق الجرد %s في %s بمبلغ %s. الرصيد الدفتري بعد التسوية %s. السبب: %s',
                    $this->actorText($actor),
                    StaffText::code($adjustment->reference),
                    StaffText::name($lockedStore->name),
                    StaffText::money($this->money($varianceCents), explicitSign: true),
                    StaffText::money($this->money($balanceAfter)),
                    StaffText::name($reason),
                ),
                $postedAt,
            );

            return [
                'adjustment' => VarianceAdjustmentResource::make($adjustment->load(['cashCount.store:id,name,kind', 'adjustedBy:id,first_name,last_name']))->resolve(),
                'replayed' => false,
            ];
        });
    }

    /** @param array<string, mixed> $data
     * @return array{reversal: array<string, mixed>, replayed: bool}
     *
     * @scramble-return array{reversal: MovementReversalResource, replayed: bool}
     */
    public function reverseTreasuryMovement(User $actor, array $data): array
    {
        $this->ensureAdmin($actor, 'reverse a treasury movement');
        $movementId = (int) $data['movement_id'];
        $reason = trim((string) $data['reason']);
        $idempotencyKey = trim((string) $data['idempotency_key']);
        $storeExpectedCents = array_key_exists('store_expected_balance', $data)
            ? $this->cents((string) $data['store_expected_balance']) : null;
        $managementExpectedCents = array_key_exists('management_expected_balance', $data)
            ? $this->cents((string) $data['management_expected_balance']) : null;
        if ($reason === '') {
            throw ValidationException::withMessages(['reason' => 'A reason is required to reverse a treasury movement.']);
        }

        $fingerprint = hash('sha256', json_encode([
            'movement_id' => $movementId,
            'store_expected_balance' => $storeExpectedCents === null ? null : $this->money($storeExpectedCents),
            'management_expected_balance' => $managementExpectedCents === null ? null : $this->money($managementExpectedCents),
            'reason' => $reason,
            'reversed_by_user_id' => $actor->id,
        ], JSON_THROW_ON_ERROR));

        $replay = $this->replayer('reversal', 'a different treasury movement reversal', $fingerprint, fn (TreasuryMovementReversal $reversal): array => MovementReversalResource::make($reversal->loadMissing(['store:id,name,kind,system_key', 'reversedBy:id,first_name,last_name']))->resolve());
        if ($replayed = $this->replayExisting(TreasuryMovementReversal::class, $idempotencyKey, $replay)) {
            return $replayed;
        }

        $selectedMovement = TreasuryMovement::query()->findOrFail($movementId);
        $operation = $this->reversibleOperation($selectedMovement);

        return $this->writeOnce(TreasuryMovementReversal::class, $idempotencyKey, $replay, function () use ($actor, $selectedMovement, $operation, $storeExpectedCents, $managementExpectedCents, $reason, $idempotencyKey, $fingerprint, $replay): array {
            $lockedStores = $this->lockStoresInOrder($operation['store_id'] === null ? [] : [$operation['store_id']]);
            $store = $operation['store_id'] === null ? null : $lockedStores->get($operation['store_id']);
            if ($operation['store_id'] !== null && ! $store) {
                throw ValidationException::withMessages(['movement_id' => 'The original site treasury account no longer exists.']);
            }
            $management = $operation['management_treasury_id'] === null
                ? null : $this->lockManagementTreasury();
            if ($management && $management->id !== $operation['management_treasury_id']) {
                throw ValidationException::withMessages(['movement_id' => 'The original management treasury account is unavailable.']);
            }

            $this->lockReversibleSource($selectedMovement);
            if ($replayed = $this->replayExisting(TreasuryMovementReversal::class, $idempotencyKey, $replay, lock: true)) {
                return $replayed;
            }
            if (TreasuryMovementReversal::query()
                ->where('original_source_type', $selectedMovement->source_type)
                ->where('original_source_id', $selectedMovement->source_id)
                ->lockForUpdate()->exists()) {
                throw new HttpException(409, 'This treasury operation has already been reversed.');
            }

            $originalMovements = TreasuryMovement::query()
                ->where('source_type', $selectedMovement->source_type)
                ->where('source_id', $selectedMovement->source_id)
                ->orderBy('id')->lockForUpdate()->get();
            if ($originalMovements->isEmpty() || $originalMovements->contains(fn (TreasuryMovement $movement): bool => ($movement->store_id !== null && $movement->store_id !== $operation['store_id'])
                || ($movement->management_treasury_id !== null && $movement->management_treasury_id !== $operation['management_treasury_id'])
            )) {
                throw ValidationException::withMessages(['movement_id' => 'The original treasury operation has an invalid account movement group.']);
            }

            $hasStoreMovement = $originalMovements->contains(fn (TreasuryMovement $movement): bool => $movement->store_id !== null);
            $hasManagementMovement = $originalMovements->contains(fn (TreasuryMovement $movement): bool => $movement->management_treasury_id !== null);
            if ($hasStoreMovement !== ($store !== null) || $hasManagementMovement !== ($management !== null)) {
                throw ValidationException::withMessages(['movement_id' => 'The original treasury operation has incomplete account movements.']);
            }
            if ($hasStoreMovement && $storeExpectedCents === null) {
                throw ValidationException::withMessages(['store_expected_balance' => 'The current site balance is required.']);
            }
            if ($hasManagementMovement && $managementExpectedCents === null) {
                throw ValidationException::withMessages(['management_expected_balance' => 'The current management balance is required.']);
            }

            $storeBefore = $store ? $this->balanceCentsForStore($store->id) : null;
            $managementBefore = $management ? $this->managementBalanceCents($management->id) : null;
            if ($storeBefore !== null && $storeBefore !== $storeExpectedCents) {
                throw new HttpException(409, 'The site treasury balance changed. Refresh it before confirming the reversal.');
            }
            if ($managementBefore !== null && $managementBefore !== $managementExpectedCents) {
                throw new HttpException(409, 'The management treasury balance changed. Refresh it before confirming the reversal.');
            }

            $storeSignedCents = $hasStoreMovement
                ? -$originalMovements->whereNotNull('store_id')->sum(fn (TreasuryMovement $movement): int => $this->cents($movement->signed_amount)) : null;
            $managementSignedCents = $hasManagementMovement
                ? -$originalMovements->whereNotNull('management_treasury_id')->sum(fn (TreasuryMovement $movement): int => $this->cents($movement->signed_amount)) : null;
            $storeAfter = $storeBefore === null ? null : $storeBefore + $storeSignedCents;
            $managementAfter = $managementBefore === null ? null : $managementBefore + $managementSignedCents;
            if ($storeAfter !== null && $storeAfter < 0) {
                throw ValidationException::withMessages(['movement_id' => 'The site has insufficient cash to reverse this treasury operation.']);
            }
            if ($managementAfter !== null && $managementAfter < 0) {
                throw ValidationException::withMessages(['movement_id' => 'The management treasury has insufficient cash to reverse this operation.']);
            }

            $postedAt = CarbonImmutable::now()->startOfSecond();
            $reversal = TreasuryMovementReversal::query()->create([
                'treasury_movement_id' => $selectedMovement->id,
                'original_source_type' => $selectedMovement->source_type,
                'original_source_id' => $selectedMovement->source_id,
                'original_movement_type' => $selectedMovement->movement_type,
                'original_reference' => $operation['reference'],
                'store_id' => $store?->id,
                'management_treasury_id' => $management?->id,
                'reversed_by_user_id' => $actor->id,
                'store_expected_balance' => $storeExpectedCents === null ? null : $this->money($storeExpectedCents),
                'management_expected_balance' => $managementExpectedCents === null ? null : $this->money($managementExpectedCents),
                'store_balance_before' => $storeBefore === null ? null : $this->money($storeBefore),
                'store_balance_after' => $storeAfter === null ? null : $this->money($storeAfter),
                'management_balance_before' => $managementBefore === null ? null : $this->money($managementBefore),
                'management_balance_after' => $managementAfter === null ? null : $this->money($managementAfter),
                'store_signed_amount' => $storeSignedCents === null ? null : $this->money($storeSignedCents),
                'management_signed_amount' => $managementSignedCents === null ? null : $this->money($managementSignedCents),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => $fingerprint,
                'reason' => $reason,
                'posted_at' => $postedAt,
            ]);
            $reversal->forceFill(['reference' => 'TR-'.str_pad((string) $reversal->id, 8, '0', STR_PAD_LEFT)])->save();

            foreach ($originalMovements as $movement) {
                TreasuryMovement::query()->create([
                    'store_id' => $movement->store_id,
                    'management_treasury_id' => $movement->management_treasury_id,
                    'movement_type' => $movement->store_id !== null
                        ? 'treasury_movement_reversal' : 'management_treasury_movement_reversal',
                    'source_type' => 'treasury_movement_reversal',
                    'source_id' => $reversal->id,
                    'signed_amount' => $this->money(-$this->cents($movement->signed_amount)),
                    'recorded_by_user_id' => $actor->id,
                    'posted_at' => $postedAt,
                ]);
            }

            if ($store) {
                $this->notifySite(
                    StaffNotificationKind::TreasuryReversal,
                    [
                        ...$this->siteOperationValues($store, $actor, $reversal->reference, $storeSignedCents, $storeAfter),
                        'original_reference' => $operation['reference'],
                        'reason' => $reason,
                    ],
                    $store,
                    'عكس حركة خزينة الإدارة',
                    sprintf('سجّل %s القيد العكسي %s للحركة %s في %s بمبلغ %s. الرصيد الدفتري بعد العكس %s. السبب: %s',
                        $this->actorText($actor),
                        StaffText::code($reversal->reference),
                        StaffText::code($operation['reference']),
                        StaffText::name($store->name),
                        StaffText::money($this->money($storeSignedCents), explicitSign: true),
                        StaffText::money($this->money($storeAfter)),
                        StaffText::name($reason),
                    ),
                    $postedAt,
                );
            }

            return [
                'reversal' => MovementReversalResource::make($reversal->load(['store:id,name,kind,system_key', 'reversedBy:id,first_name,last_name']))->resolve(),
                'replayed' => false,
            ];
        },
            onRace: function () use ($selectedMovement): void {
                if (TreasuryMovementReversal::query()
                    ->where('original_source_type', $selectedMovement->source_type)
                    ->where('original_source_id', $selectedMovement->source_id)->exists()) {
                    throw new HttpException(409, 'This treasury operation has already been reversed.');
                }
            },
        );
    }

    /** @return array{source_type: string, source_id: int, reference: string, store_id: ?int, management_treasury_id: ?int} */
    private function reversibleOperation(TreasuryMovement $movement): array
    {
        [$model, $storeColumn] = $this->reversibleSource($movement);
        $sourceId = (int) $movement->source_id;
        $record = $model::query()->findOrFail($sourceId);

        return [
            'source_type' => $movement->source_type,
            'source_id' => $sourceId,
            'reference' => (string) $record->reference,
            'store_id' => $storeColumn === null ? null : (int) $record->{$storeColumn},
            'management_treasury_id' => $record->management_treasury_id === null ? null : (int) $record->management_treasury_id,
        ];
    }

    private function lockReversibleSource(TreasuryMovement $movement): void
    {
        [$model] = $this->reversibleSource($movement);
        $model::query()->whereKey((int) $movement->source_id)->lockForUpdate()->firstOrFail();
    }

    /** @return array{0: class-string<Model>, 1: ?string} */
    private function reversibleSource(TreasuryMovement $movement): array
    {
        return self::OPERATION_SOURCES[$movement->source_type]
            ?? throw ValidationException::withMessages(['movement_id' => 'This treasury movement type cannot be reversed here.']);
    }

    /**
     * Where the cash is, and one page of what moved in the account of the management.
     *
     * @return array<string, mixed>
     */
    public function managementTreasury(User $actor, int $page = 1, int $perPage = 25): array
    {
        $this->ensureAdmin($actor, 'view the management treasury');
        $management = ManagementTreasury::query()->where('account_key', 'management')->firstOrFail();
        $asOfSql = CarbonImmutable::now()->format('Y-m-d H:i:s');
        $sitesTotalCents = 0;
        $sites = $this->cashSites()->map(function (Store $store) use ($asOfSql, &$sitesTotalCents): array {
            $balanceCents = $this->balanceCentsForStore($store->id);
            $sitesTotalCents += $balanceCents;
            $latestCount = $this->latestCountThrough($store, $asOfSql);
            $adjustment = $latestCount ? $this->activeVarianceAdjustment($latestCount->id) : null;

            return [
                'store' => CashSiteResource::make($store)->resolve(),
                'balance' => $this->money($balanceCents),
                'latest_count' => $latestCount ? [
                    ...CashCountResource::make($latestCount)->resolve(),
                    'adjustment_reference' => $adjustment?->reference,
                    'adjustment' => $adjustment ? ActiveVarianceAdjustmentResource::make($adjustment, $this->storeLegIds(['treasury_variance_adjustment' => [$adjustment->id]], $adjustment->store_id)['treasury_variance_adjustment-'.$adjustment->id] ?? null)->resolve() : null,
                ] : null,
                'cash_count_status' => $this->buildCashCountStatus($latestCount, $balanceCents, $adjustment),
            ];
        })->all();

        return [
            'management' => [
                'id' => $management->id,
                'name' => $management->name,
                'balance' => $this->money($this->managementBalanceCents($management->id)),
                'today' => $this->managementToday($management->id),
            ],
            'sites' => $sites,
            'sites_total' => $this->money($sitesTotalCents),
            ...$this->managementLedger($management->id, $page, $perPage),
            'spending_summary' => $this->managementSpendingSummary($management->id),
        ];
    }

    /** @param array<string, mixed> $data
     * @return array{spending: array<string, mixed>, replayed: bool}
     *
     * @scramble-return array{spending: ManagementSpendingResource, replayed: bool}
     */
    public function spendManagementTreasury(User $actor, array $data): array
    {
        $this->ensureAdmin($actor, 'spend from the management treasury');
        $amountCents = $this->cents((string) $data['amount']);
        $category = (string) $data['category'];
        $expectedCents = $this->cents((string) $data['expected_balance']);
        $note = trim((string) ($data['note'] ?? '')) ?: null;
        $idempotencyKey = trim((string) $data['idempotency_key']);
        if ($category === 'other' && $note === null) {
            throw ValidationException::withMessages(['note' => 'A note is required for other management treasury spending.']);
        }
        $fingerprint = hash('sha256', json_encode([
            'amount' => $this->money($amountCents),
            'category' => $category,
            'expected_balance' => $this->money($expectedCents),
            'note' => $note,
            'spent_by_user_id' => $actor->id,
        ], JSON_THROW_ON_ERROR));

        $replay = $this->replayer('spending', 'a different management treasury spending', $fingerprint, fn (ManagementTreasurySpending $spending): array => ManagementSpendingResource::make($spending->loadMissing('spentBy:id,first_name,last_name'))->resolve());
        if ($replayed = $this->replayExisting(ManagementTreasurySpending::class, $idempotencyKey, $replay)) {
            return $replayed;
        }

        return $this->writeOnce(ManagementTreasurySpending::class, $idempotencyKey, $replay, function () use ($actor, $amountCents, $category, $expectedCents, $note, $idempotencyKey, $fingerprint, $replay): array {
            $management = $this->lockManagementTreasury();
            if ($replayed = $this->replayExisting(ManagementTreasurySpending::class, $idempotencyKey, $replay, lock: true)) {
                return $replayed;
            }

            $balanceBefore = $this->managementBalanceCents($management->id);
            if ($balanceBefore !== $expectedCents) {
                throw new HttpException(409, 'The management treasury balance changed. Refresh it before confirming the spending.');
            }
            if ($amountCents > $balanceBefore) {
                throw ValidationException::withMessages(['amount' => 'The spending amount exceeds the available management treasury balance.']);
            }

            $postedAt = CarbonImmutable::now()->startOfSecond();
            $balanceAfter = $balanceBefore - $amountCents;
            $spending = ManagementTreasurySpending::query()->create([
                'management_treasury_id' => $management->id,
                'spent_by_user_id' => $actor->id,
                'category' => $category,
                'amount' => $this->money($amountCents),
                'expected_balance' => $this->money($expectedCents),
                'management_balance_before' => $this->money($balanceBefore),
                'management_balance_after' => $this->money($balanceAfter),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => $fingerprint,
                'note' => $note,
                'posted_at' => $postedAt,
            ]);
            $spending->forceFill(['reference' => 'MS-'.str_pad((string) $spending->id, 8, '0', STR_PAD_LEFT)])->save();
            TreasuryMovement::query()->create([
                'management_treasury_id' => $management->id,
                'movement_type' => 'management_treasury_spending',
                'source_type' => 'management_treasury_spending',
                'source_id' => $spending->id,
                'signed_amount' => '-'.$this->money($amountCents),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $postedAt,
            ]);

            return [
                'spending' => ManagementSpendingResource::make($spending->load('spentBy:id,first_name,last_name'))->resolve(),
                'replayed' => false,
            ];
        });
    }

    /** @param array<string, mixed> $data
     * @return array{deposit: array<string, mixed>, replayed: bool}
     *
     * @scramble-return array{deposit: ManagementDepositResource, replayed: bool}
     */
    public function depositManagementTreasury(User $actor, array $data): array
    {
        $this->ensureAdmin($actor, 'deposit into the management treasury');
        $amountCents = $this->cents((string) $data['amount']);
        $expectedCents = $this->cents((string) $data['expected_balance']);
        $note = trim((string) $data['note']);
        $idempotencyKey = trim((string) $data['idempotency_key']);
        $fingerprint = hash('sha256', json_encode([
            'amount' => $this->money($amountCents),
            'expected_balance' => $this->money($expectedCents),
            'note' => $note,
            'deposited_by_user_id' => $actor->id,
        ], JSON_THROW_ON_ERROR));

        $replay = $this->replayer('deposit', 'a different management treasury deposit', $fingerprint, fn (ManagementTreasuryDeposit $deposit): array => ManagementDepositResource::make($deposit->loadMissing('depositedBy:id,first_name,last_name'))->resolve());
        if ($replayed = $this->replayExisting(ManagementTreasuryDeposit::class, $idempotencyKey, $replay)) {
            return $replayed;
        }

        return $this->writeOnce(ManagementTreasuryDeposit::class, $idempotencyKey, $replay, function () use ($actor, $amountCents, $expectedCents, $note, $idempotencyKey, $fingerprint, $replay): array {
            $management = $this->lockManagementTreasury();
            if ($replayed = $this->replayExisting(ManagementTreasuryDeposit::class, $idempotencyKey, $replay, lock: true)) {
                return $replayed;
            }

            $balanceBefore = $this->managementBalanceCents($management->id);
            if ($balanceBefore !== $expectedCents) {
                throw new HttpException(409, 'The management treasury balance changed. Refresh it before confirming the deposit.');
            }

            $postedAt = CarbonImmutable::now()->startOfSecond();
            $balanceAfter = $balanceBefore + $amountCents;
            $deposit = ManagementTreasuryDeposit::query()->create([
                'management_treasury_id' => $management->id,
                'deposited_by_user_id' => $actor->id,
                'amount' => $this->money($amountCents),
                'expected_balance' => $this->money($expectedCents),
                'management_balance_before' => $this->money($balanceBefore),
                'management_balance_after' => $this->money($balanceAfter),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => $fingerprint,
                'note' => $note,
                'posted_at' => $postedAt,
            ]);
            $deposit->forceFill(['reference' => 'MD-'.str_pad((string) $deposit->id, 8, '0', STR_PAD_LEFT)])->save();
            TreasuryMovement::query()->create([
                'management_treasury_id' => $management->id,
                'movement_type' => 'management_treasury_deposit',
                'source_type' => 'management_treasury_deposit',
                'source_id' => $deposit->id,
                'signed_amount' => $this->money($amountCents),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $postedAt,
            ]);

            return [
                'deposit' => ManagementDepositResource::make($deposit->load('depositedBy:id,first_name,last_name'))->resolve(),
                'replayed' => false,
            ];
        });
    }

    /** @param array<string, mixed> $data
     * @return array{funding: array<string, mixed>, replayed: bool}
     *
     * @scramble-return array{funding: SiteCashFundingResource, replayed: bool}
     */
    public function fundStoreTreasury(User $actor, array $data): array
    {
        $this->ensureAdmin($actor, 'fund a store treasury');
        $storeId = (int) $data['store_id'];
        $amountCents = $this->cents((string) $data['amount']);
        $managementExpectedCents = $this->cents((string) $data['management_expected_balance']);
        $storeExpectedCents = $this->cents((string) $data['store_expected_balance']);
        $note = trim((string) ($data['note'] ?? '')) ?: null;
        $idempotencyKey = trim((string) $data['idempotency_key']);
        $fingerprint = hash('sha256', json_encode([
            'store_id' => $storeId,
            'amount' => $this->money($amountCents),
            'management_expected_balance' => $this->money($managementExpectedCents),
            'store_expected_balance' => $this->money($storeExpectedCents),
            'note' => $note,
            'funded_by_user_id' => $actor->id,
        ], JSON_THROW_ON_ERROR));

        $replay = $this->replayer('funding', 'different store funding', $fingerprint, fn (TreasuryFunding $funding): array => SiteCashFundingResource::make($funding->loadMissing(['destinationStore:id,name,kind,system_key', 'fundedBy:id,first_name,last_name']))->resolve());
        if ($replayed = $this->replayExisting(TreasuryFunding::class, $idempotencyKey, $replay)) {
            return $replayed;
        }

        $destinationStore = Store::query()->find($storeId);
        if (! $destinationStore || ! $this->isCashSite($destinationStore) || ApiPresenter::normalizeStoreStatus($destinationStore->status) !== 'active') {
            throw ValidationException::withMessages([
                'store_id' => 'Choose an active physical store or the online store COD cash account.',
            ]);
        }

        return $this->writeOnce(TreasuryFunding::class, $idempotencyKey, $replay, function () use ($actor, $destinationStore, $amountCents, $managementExpectedCents, $storeExpectedCents, $note, $idempotencyKey, $fingerprint, $replay): array {
            $lockedStore = $this->lockStoresInOrder([$destinationStore->id])->get($destinationStore->id);
            if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                throw ValidationException::withMessages([
                    'store_id' => 'Choose an active physical store or the online store COD cash account.',
                ]);
            }
            $management = $this->lockManagementTreasury();
            if ($replayed = $this->replayExisting(TreasuryFunding::class, $idempotencyKey, $replay, lock: true)) {
                return $replayed;
            }

            $managementBefore = $this->managementBalanceCents($management->id);
            if ($managementBefore !== $managementExpectedCents) {
                throw new HttpException(409, 'The management treasury balance changed. Refresh it before confirming the store funding.');
            }
            $storeBefore = $this->balanceCentsForStore($lockedStore->id);
            if ($storeBefore !== $storeExpectedCents) {
                throw new HttpException(409, 'The store treasury balance changed. Refresh it before confirming the funding.');
            }
            if ($amountCents > $managementBefore) {
                throw ValidationException::withMessages(['amount' => 'The funding amount exceeds the available management treasury balance.']);
            }

            $postedAt = CarbonImmutable::now()->startOfSecond();
            $managementAfter = $managementBefore - $amountCents;
            $storeAfter = $storeBefore + $amountCents;
            $funding = TreasuryFunding::query()->create([
                'management_treasury_id' => $management->id,
                'destination_store_id' => $lockedStore->id,
                'funded_by_user_id' => $actor->id,
                'amount' => $this->money($amountCents),
                'management_expected_balance' => $this->money($managementExpectedCents),
                'store_expected_balance' => $this->money($storeExpectedCents),
                'management_balance_before' => $this->money($managementBefore),
                'management_balance_after' => $this->money($managementAfter),
                'store_balance_before' => $this->money($storeBefore),
                'store_balance_after' => $this->money($storeAfter),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => $fingerprint,
                'note' => $note,
                'posted_at' => $postedAt,
            ]);
            $funding->forceFill(['reference' => 'SF-'.str_pad((string) $funding->id, 8, '0', STR_PAD_LEFT)])->save();
            TreasuryMovement::query()->create([
                'management_treasury_id' => $management->id,
                'movement_type' => 'management_treasury_site_funding',
                'source_type' => 'site_cash_funding',
                'source_id' => $funding->id,
                'signed_amount' => '-'.$this->money($amountCents),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $postedAt,
            ]);
            TreasuryMovement::query()->create([
                'store_id' => $lockedStore->id,
                'movement_type' => 'site_cash_funding',
                'source_type' => 'site_cash_funding',
                'source_id' => $funding->id,
                'signed_amount' => $this->money($amountCents),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $postedAt,
            ]);
            $this->notifySiteFunding($lockedStore, $actor, $funding, $amountCents, $storeAfter);

            return [
                'funding' => SiteCashFundingResource::make($funding->load(['destinationStore:id,name,kind,system_key', 'fundedBy:id,first_name,last_name']))->resolve(),
                'replayed' => false,
            ];
        });
    }

    /** @param array<string, mixed> $data
     * @return array{withdrawal: array<string, mixed>, replayed: bool}
     *
     * @scramble-return array{withdrawal: TreasuryWithdrawalResource, replayed: bool}
     */
    public function withdraw(User $actor, array $data): array
    {
        $this->ensureAdmin($actor, 'withdraw site cash');
        $storeId = (int) $data['store_id'];
        $mode = (string) $data['mode'];
        $expectedCents = $this->cents((string) $data['expected_balance']);
        $requestedCents = $mode === 'partial' ? $this->cents((string) $data['amount']) : null;
        $cashCountId = isset($data['cash_count_id']) ? (int) $data['cash_count_id'] : null;
        $note = trim((string) ($data['note'] ?? '')) ?: null;
        $idempotencyKey = trim((string) $data['idempotency_key']);
        $fingerprint = hash('sha256', json_encode([
            'source_store_id' => $storeId,
            'mode' => $mode,
            'amount' => $requestedCents === null ? null : $this->money($requestedCents),
            'expected_balance' => $this->money($expectedCents),
            'cash_count_id' => $cashCountId,
            'note' => $note,
            'withdrawn_by_user_id' => $actor->id,
        ], JSON_THROW_ON_ERROR));

        $replay = $this->replayer('withdrawal', 'a different treasury withdrawal', $fingerprint, fn (TreasuryWithdrawal $withdrawal): array => TreasuryWithdrawalResource::make($withdrawal->loadMissing(['sourceStore:id,name,kind,system_key', 'withdrawnBy:id,first_name,last_name', 'cashCount.store:id,name,kind', 'cashCount.countedBy:id,first_name,last_name']))->resolve());
        if ($replayed = $this->replayExisting(TreasuryWithdrawal::class, $idempotencyKey, $replay)) {
            return $replayed;
        }

        $sourceStore = Store::query()->find($storeId);
        if (! $sourceStore || ! $this->isCashSite($sourceStore) || ApiPresenter::normalizeStoreStatus($sourceStore->status) !== 'active') {
            throw ValidationException::withMessages([
                'store_id' => 'Choose an active physical store or the online store COD cash account.',
            ]);
        }

        return $this->writeOnce(TreasuryWithdrawal::class, $idempotencyKey, $replay, function () use ($actor, $sourceStore, $mode, $expectedCents, $requestedCents, $cashCountId, $note, $idempotencyKey, $fingerprint, $replay): array {
            $lockedStores = $this->lockStoresInOrder([$sourceStore->id]);
            $lockedStore = $lockedStores->get($sourceStore->id);
            if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                throw ValidationException::withMessages([
                    'store_id' => 'Choose an active physical store or the online store COD cash account.',
                ]);
            }

            $management = $this->lockManagementTreasury();
            if ($replayed = $this->replayExisting(TreasuryWithdrawal::class, $idempotencyKey, $replay, lock: true)) {
                return $replayed;
            }

            $sourceBefore = $this->balanceCentsForStore($lockedStore->id);
            if ($sourceBefore !== $expectedCents) {
                throw new HttpException(409, 'The treasury balance changed. Refresh it before confirming the withdrawal.');
            }
            if ($sourceBefore <= 0) {
                throw ValidationException::withMessages([
                    'amount' => 'There is no positive cash balance available to withdraw.',
                ]);
            }

            $cashCount = $cashCountId === null
                ? null
                : TreasuryCashCount::query()->whereKey($cashCountId)->lockForUpdate()->firstOrFail();
            if ($cashCount && ((int) $cashCount->store_id !== $lockedStore->id
                || $this->countSnapshotCents($cashCount, $this->activeVarianceAdjustment($cashCount->id)) !== $expectedCents)) {
                throw ValidationException::withMessages([
                    'cash_count_id' => 'Choose a cash count for this site and ledger snapshot.',
                ]);
            }
            if ($cashCount && TreasuryWithdrawal::query()->where('treasury_cash_count_id', $cashCount->id)->exists()) {
                throw new HttpException(409, 'This cash count is already linked to a withdrawal. Record a new count before continuing.');
            }

            $countedCents = $cashCount === null ? null : $this->cents($cashCount->actual_amount);
            if ($mode === 'full' && $countedCents !== null && $countedCents > $sourceBefore) {
                throw ValidationException::withMessages([
                    'cash_count_id' => 'The physical count exceeds the book balance. Choose a partial withdrawal or resolve the discrepancy first.',
                ]);
            }
            $amountCents = $mode === 'full' ? ($countedCents ?? $sourceBefore) : (int) $requestedCents;
            if ($amountCents <= 0) {
                throw ValidationException::withMessages([
                    'amount' => 'A withdrawal must include a positive amount of cash received.',
                ]);
            }
            if ($amountCents > $sourceBefore) {
                throw ValidationException::withMessages([
                    'amount' => 'The withdrawal amount exceeds the available treasury balance.',
                ]);
            }
            if ($mode === 'partial' && $countedCents !== null && $amountCents > $countedCents) {
                throw ValidationException::withMessages([
                    'amount' => 'The withdrawal amount exceeds the cash counted before handover.',
                ]);
            }

            $postedAt = CarbonImmutable::now()->startOfSecond();
            $managementBefore = $this->managementBalanceCents($management->id);
            $sourceAfter = $sourceBefore - $amountCents;
            $managementAfter = $managementBefore + $amountCents;
            $withdrawal = TreasuryWithdrawal::query()->create([
                'source_store_id' => $lockedStore->id,
                'management_treasury_id' => $management->id,
                'withdrawn_by_user_id' => $actor->id,
                'treasury_cash_count_id' => $cashCount?->id,
                'mode' => $mode,
                'amount' => $this->money($amountCents),
                'expected_balance' => $this->money($expectedCents),
                'source_balance_before' => $this->money($sourceBefore),
                'source_balance_after' => $this->money($sourceAfter),
                'management_balance_before' => $this->money($managementBefore),
                'management_balance_after' => $this->money($managementAfter),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => $fingerprint,
                'note' => $note,
                'posted_at' => $postedAt,
            ]);
            $withdrawal->forceFill(['reference' => 'TW-'.str_pad((string) $withdrawal->id, 8, '0', STR_PAD_LEFT)])->save();

            TreasuryMovement::query()->create([
                'store_id' => $lockedStore->id,
                'movement_type' => 'treasury_withdrawal',
                'source_type' => 'treasury_withdrawal',
                'source_id' => $withdrawal->id,
                'signed_amount' => '-'.$this->money($amountCents),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $postedAt,
            ]);
            TreasuryMovement::query()->create([
                'management_treasury_id' => $management->id,
                'movement_type' => 'management_treasury_receipt',
                'source_type' => 'treasury_withdrawal',
                'source_id' => $withdrawal->id,
                'signed_amount' => $this->money($amountCents),
                'recorded_by_user_id' => $actor->id,
                'posted_at' => $postedAt,
            ]);

            $this->notifySiteWithdrawal($lockedStore, $actor, $withdrawal, $amountCents, $sourceAfter);

            return [
                'withdrawal' => TreasuryWithdrawalResource::make($withdrawal->load(['sourceStore:id,name,kind,system_key', 'withdrawnBy:id,first_name,last_name', 'cashCount.store:id,name,kind', 'cashCount.countedBy:id,first_name,last_name']))->resolve(),
                'replayed' => false,
            ];
        });
    }

    /**
     * @return array{by_category: array<string, string>, total: string}
     *
     * @scramble-return array{by_category: array{salaries: string, owner_draw: string, general_admin: string, other: string}, total: string}
     */
    private function managementSpendingSummary(int $managementTreasuryId): array
    {
        $spent = ManagementTreasurySpending::query()->where('management_treasury_id', $managementTreasuryId)->get(['category', 'amount'])->groupBy('category');
        $byCategory = [];
        $totalCents = 0;
        foreach (['salaries', 'owner_draw', 'general_admin', 'other'] as $category) {
            $amountCents = $spent->get($category, collect())->sum(fn (ManagementTreasurySpending $spending): int => $this->cents($spending->amount));
            $byCategory[$category] = $this->money($amountCents);
            $totalCents += $amountCents;
        }

        return ['by_category' => $byCategory, 'total' => $this->money($totalCents)];
    }

    /**
     * The movements of the account, the latest first. Each stands behind its row in `treasury_movements`, which keeps the
     * order and the sign; its own record says what it was for.
     *
     * @return array<string, mixed>
     *
     * @scramble-return array{
     *     movements: list<array{
     *         id: int, type: string, source_type: string, reference: string, category?: string, original_reference?: string,
     *         amount: string, signed_amount: string, direction: string, balance_after: string,
     *         store: array{id: int, name: string, kind: string, cash_type: string}|null, recorded_by: string, note: string|null, posted_at: string|null,
     *         movement_id: int|null, reversed_by: string|null,
     *     }>,
     *     movements_page: array{page: int, per_page: int, total: int},
     * }
     */
    private function managementLedger(int $managementTreasuryId, int $page, int $perPage): array
    {
        $all = TreasuryMovement::query()->where('management_treasury_id', $managementTreasuryId)->whereIn('source_type', array_keys(self::LEDGER_RECORDS));
        $shown = $all->clone()->orderByDesc('posted_at')->orderByDesc('id')->forPage($page, $perPage)->get(['id', 'source_type', 'source_id', 'signed_amount', 'posted_at']);
        $sourcesOf = fn (string $type): Collection => $shown->where('source_type', $type)->pluck('source_id');
        $records = collect(self::LEDGER_RECORDS)->map(fn (array $record, string $type): EloquentCollection => $sourcesOf($type)->isEmpty()
            ? new EloquentCollection
            : $record['model']::query()->with(array_map(
                fn (string $relation): string => $relation.($relation === $record['by'] ? ':id,first_name,last_name' : ':id,name,kind,system_key'),
                array_filter([$record['store'], $record['by']]),
            ))->findMany($sourcesOf($type))->keyBy('id'));
        $reversedBy = TreasuryMovementReversal::query()
            ->whereIn('original_source_type', $shown->pluck('source_type')->unique())->whereIn('original_source_id', $shown->pluck('source_id')->unique())
            ->get(['reference', 'original_source_type', 'original_source_id'])
            ->keyBy(fn (TreasuryMovementReversal $reversal): string => $reversal->original_source_type.':'.$reversal->original_source_id);

        return [
            'movements' => $shown->map(function (TreasuryMovement $movement) use ($records, $reversedBy): array {
                $type = $movement->source_type;
                ['store' => $store, 'by' => $by] = self::LEDGER_RECORDS[$type];
                $record = $records[$type][$movement->source_id];
                $signedCents = $this->cents($movement->signed_amount);
                $isReversal = $type === 'treasury_movement_reversal';

                return [
                    'id' => $record->id,
                    'type' => $isReversal ? 'movement_reversal' : $type,
                    'source_type' => $type,
                    'reference' => $record->reference,
                    ...($type === 'management_treasury_spending' ? ['category' => $record->category] : []),
                    ...($isReversal ? ['original_reference' => $record->original_reference] : []),
                    'amount' => $this->money(abs($signedCents)),
                    'signed_amount' => $this->money($signedCents),
                    'direction' => $signedCents >= 0 ? 'incoming' : 'outgoing',
                    'balance_after' => $this->money($this->cents($record->management_balance_after)),
                    'store' => $store && $record->{$store} ? CashSiteResource::make($record->{$store})->resolve() : null,
                    'recorded_by' => ApiPresenter::fullName($record->{$by}?->first_name, $record->{$by}?->last_name),
                    'note' => $isReversal ? $record->reason : $record->note,
                    'posted_at' => $movement->posted_at?->toIso8601String(),
                    'movement_id' => $isReversal ? null : $movement->id,
                    'reversed_by' => $isReversal ? null : $reversedBy->get($type.':'.$movement->source_id)?->reference,
                ];
            })->all(),
            'movements_page' => ['page' => $page, 'per_page' => $perPage, 'total' => $all->count()],
        ];
    }

    private function lockManagementTreasury(): ManagementTreasury
    {
        if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
            DB::table('management_treasuries')
                ->where('account_key', 'management')
                ->update(['updated_at' => DB::raw('updated_at')]);
        }

        return ManagementTreasury::query()
            ->where('account_key', 'management')
            ->lockForUpdate()
            ->firstOrFail();
    }

    private function throwIfDatabaseBusy(QueryException $exception): never
    {
        if (! (new ConcurrencyErrorDetector)->causedByConcurrencyError($exception)) {
            throw $exception;
        }

        throw new HttpResponseException(response()->json([
            'message' => 'Treasury storage is busy. Retry shortly.',
        ], 503)->header('Retry-After', '1'));
    }

    /**
     * The replayed response when $model already holds a write for this idempotency key.
     *
     * @param  class-string<Model>  $model
     * @return array<string, mixed>|null
     */
    private function replayExisting(string $model, string $idempotencyKey, Closure $replay, bool $lock = false): ?array
    {
        $query = $model::query()->where('idempotency_key', $idempotencyKey);
        $existing = ($lock ? $query->lockForUpdate() : $query)->first();

        return $existing ? $replay($existing) : null;
    }

    /**
     * Runs one idempotent treasury write in a retried transaction. When the write fails because a
     * concurrent request stored the same key, that write is replayed. Otherwise $onRace may raise a
     * domain conflict, and a busy database becomes a 503.
     *
     * @param  class-string<Model>  $model
     * @return array<string, mixed>
     */
    private function writeOnce(string $model, string $idempotencyKey, Closure $replay, Closure $write, ?Closure $onRace = null): array
    {
        try {
            return DB::transaction($write, attempts: 5);
        } catch (QueryException $exception) {
            $existing = null;
            try {
                $existing = $model::query()->where('idempotency_key', $idempotencyKey)->first();
                if (! $existing && $onRace) {
                    $onRace();
                }
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if (! $existing) {
                $this->throwIfDatabaseBusy($exception);
            }

            return $replay($existing);
        }
    }

    /**
     * The replay for one operation: the stored write when the request fingerprint matches, or a
     * 409 naming the operation the key was first used for.
     */
    private function replayer(string $resultKey, string $operation, string $fingerprint, Closure $map): Closure
    {
        return function (Model $record) use ($resultKey, $operation, $fingerprint, $map): array {
            if (! $record->request_fingerprint || ! hash_equals($record->request_fingerprint, $fingerprint)) {
                throw new HttpException(409, 'This idempotency key was already used for '.$operation.'.');
            }

            return [$resultKey => $map($record), 'replayed' => true];
        };
    }

    private function ensureAdmin(User $actor, string $operation): void
    {
        if ($actor->type !== 'admin') {
            throw new HttpException(403, 'Only the store administrator can '.$operation.'.');
        }
    }

    private function isCashSite(Store $store): bool
    {
        return $store->kind === 'physical' || $store->system_key === 'online-store';
    }

    /** @return Collection<int, Store> */
    private function cashSites()
    {
        return Store::query()
            ->where(fn (Builder $query) => $query->where('kind', 'physical')->orWhere('system_key', 'online-store'))
            ->orderBy('id')
            ->get()
            ->filter(fn (Store $store): bool => ApiPresenter::normalizeStoreStatus($store->status) === 'active')
            ->values();
    }

    public function balanceCentsForStore(int $storeId): int
    {
        return $this->movementCents(TreasuryMovement::query()->where('store_id', $storeId));
    }

    private function managementBalanceCents(int $managementTreasuryId): int
    {
        return $this->movementCents(TreasuryMovement::query()->where('management_treasury_id', $managementTreasuryId));
    }

    /**
     * The management treasury's business day so far: the balance carried in, and the cash received
     * and paid out since the day started (Admin home card, #95 §6).
     *
     * @return array{business_date: string, opening_balance: string, incoming_amount: string, outgoing_amount: string}
     */
    private function managementToday(int $managementTreasuryId): array
    {
        $day = BusinessDay::today();
        $start = $day->startUtc();
        $ledger = fn (): Builder => TreasuryMovement::query()->where('management_treasury_id', $managementTreasuryId);
        $todayCents = $ledger()->where('posted_at', '>=', $start)->where('posted_at', '<', $day->endUtc())->get(['signed_amount'])
            ->map(fn (TreasuryMovement $movement): int => $this->cents($movement->signed_amount));

        return [
            'business_date' => $day->date(),
            'opening_balance' => $this->money($this->movementCents($ledger()->where('posted_at', '<', $start))),
            'incoming_amount' => $this->money($todayCents->filter(fn (int $cents): bool => $cents > 0)->sum()),
            'outgoing_amount' => $this->money(-$todayCents->filter(fn (int $cents): bool => $cents < 0)->sum()),
        ];
    }

    private function notifyCashCountVariance(Store $store, int $countId, int $varianceCents): void
    {
        $variance = $this->money($varianceCents);
        SystemNotification::record(
            StaffNotificationKind::CashCountVariance,
            ['count' => $countId, 'amount' => $variance, 'site' => $store->englishName()],
            [
                'audience' => 'admin',
                'store_id' => $store->id,
                'type' => 'financial',
                'title' => 'فرق في عدّ الخزينة',
                'description' => sprintf('سجّل العدّ رقم %s فرقاً قدره %s في %s.', $countId, StaffText::money($variance), StaffText::name($store->name)),
                'link' => '/admin/financial-reports?tab=treasury&countId='.$countId,
            ],
        );
    }

    private function notifySiteWithdrawal(Store $store, User $actor, TreasuryWithdrawal $withdrawal, int $amountCents, int $remainingCents): void
    {
        $this->notifySite(
            StaffNotificationKind::TreasuryWithdrawal,
            [...$this->siteOperationValues($store, $actor, $withdrawal->reference, $amountCents, $remainingCents), 'note' => $withdrawal->note ?: null],
            $store,
            'سحب إلى خزينة الإدارة',
            sprintf(
                'سجّل %s سحب %s من %s إلى خزينة الإدارة. الرصيد الدفتري المتبقي %s. المرجع %s.%s',
                $this->actorText($actor),
                StaffText::money($this->money($amountCents)),
                StaffText::name($store->name),
                StaffText::money($this->money($remainingCents)),
                StaffText::code($withdrawal->reference),
                $withdrawal->note ? ' '.StaffText::name($withdrawal->note) : '',
            ),
            $withdrawal->posted_at,
        );
    }

    private function notifySiteFunding(Store $store, User $actor, TreasuryFunding $funding, int $amountCents, int $remainingCents): void
    {
        $this->notifySite(
            StaffNotificationKind::TreasuryFunding,
            [...$this->siteOperationValues($store, $actor, $funding->reference, $amountCents, $remainingCents), 'note' => $funding->note ?: null],
            $store,
            'تغذية من خزينة الإدارة',
            sprintf(
                'سجّل %s تغذية بمبلغ %s من خزينة الإدارة إلى %s. الرصيد الدفتري بعد التغذية %s. المرجع %s.%s',
                $this->actorText($actor),
                StaffText::money($this->money($amountCents)),
                StaffText::name($store->name),
                StaffText::money($this->money($remainingCents)),
                StaffText::code($funding->reference),
                $funding->note ? ' '.StaffText::name($funding->note) : '',
            ),
            $funding->posted_at,
        );
    }

    /**
     * Tells the manager of a site what the administration did in its treasury; the link opens that day's report.
     *
     * @param  array<string, mixed>  $values
     */
    private function notifySite(
        StaffNotificationKind $kind,
        array $values,
        Store $store,
        string $title,
        string $description,
        \DateTimeInterface $postedAt,
    ): void {
        $online = $store->system_key === 'online-store';
        SystemNotification::record($kind, $values, [
            'audience' => $online ? 'online-manager' : 'store-manager',
            'store_id' => $online ? null : $store->id,
            'type' => 'financial',
            'title' => $title,
            'description' => $description,
            'link' => '/store/?page=financial-reports&tab=treasury&date='.BusinessDay::containing($postedAt)->date(),
        ]);
    }

    /**
     * The values that every treasury notification of a site carries.
     *
     * @return array<string, ?string>
     */
    private function siteOperationValues(Store $store, User $actor, string $reference, int $amountCents, int $balanceCents): array
    {
        return [
            'actor' => ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: null,
            'reference' => $reference,
            'site' => $store->englishName(),
            'amount' => $this->money($amountCents),
            'balance' => $this->money($balanceCents),
        ];
    }

    private function actorText(User $actor): string
    {
        $name = ApiPresenter::fullName($actor->first_name, $actor->last_name);

        return $name === '' ? 'مدير المتاجر' : StaffText::name($name);
    }

    /** @return array<int, array<string, mixed>> */
    private function siteManagementMovements(Store $store, CarbonImmutable $start, string $asOfSql): array
    {
        $withdrawals = TreasuryWithdrawal::query()->with('withdrawnBy:id,first_name,last_name')
            ->where('source_store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->get();
        $fundings = TreasuryFunding::query()->with('fundedBy:id,first_name,last_name')
            ->where('destination_store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->get();
        $varianceAdjustments = TreasuryVarianceAdjustment::query()->with('adjustedBy:id,first_name,last_name')
            ->where('store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->get();
        $sources = [
            'treasury_withdrawal' => $withdrawals->modelKeys(),
            'site_cash_funding' => $fundings->modelKeys(),
            'treasury_variance_adjustment' => $varianceAdjustments->modelKeys(),
        ];
        $legs = $this->storeLegIds($sources, $store->id);
        $reversedBy = $this->reversalReferences($sources);

        $withdrawals = $withdrawals
            ->map(fn (TreasuryWithdrawal $withdrawal): array => [
                'id' => 'treasury_withdrawal-'.$withdrawal->id,
                'type' => 'treasury_withdrawal',
                'reference' => $withdrawal->reference,
                'movement_id' => $legs['treasury_withdrawal-'.$withdrawal->id] ?? null,
                'reversed_by' => $reversedBy['treasury_withdrawal-'.$withdrawal->id] ?? null,
                'signed_amount' => '-'.$this->money($this->cents($withdrawal->amount)),
                'direction' => 'outgoing',
                'amount' => $this->money($this->cents($withdrawal->amount)),
                'posted_at' => $withdrawal->posted_at?->toIso8601String(),
                'recorded_by' => ApiPresenter::fullName($withdrawal->withdrawnBy?->first_name, $withdrawal->withdrawnBy?->last_name),
                'note' => $withdrawal->note,
            ]);
        $fundings = $fundings
            ->map(fn (TreasuryFunding $funding): array => [
                'id' => 'site_cash_funding-'.$funding->id,
                'type' => 'site_cash_funding',
                'reference' => $funding->reference,
                'movement_id' => $legs['site_cash_funding-'.$funding->id] ?? null,
                'reversed_by' => $reversedBy['site_cash_funding-'.$funding->id] ?? null,
                'signed_amount' => $this->money($this->cents($funding->amount)),
                'direction' => 'incoming',
                'amount' => $this->money($this->cents($funding->amount)),
                'posted_at' => $funding->posted_at?->toIso8601String(),
                'recorded_by' => ApiPresenter::fullName($funding->fundedBy?->first_name, $funding->fundedBy?->last_name),
                'note' => $funding->note,
            ]);
        $varianceAdjustments = $varianceAdjustments
            ->map(fn (TreasuryVarianceAdjustment $adjustment): array => [
                'id' => 'treasury_variance_adjustment-'.$adjustment->id,
                'type' => 'treasury_variance_adjustment',
                'reference' => $adjustment->reference,
                'movement_id' => $legs['treasury_variance_adjustment-'.$adjustment->id] ?? null,
                'reversed_by' => $reversedBy['treasury_variance_adjustment-'.$adjustment->id] ?? null,
                'signed_amount' => $this->money($this->cents($adjustment->variance_amount)),
                'direction' => $this->cents($adjustment->variance_amount) >= 0 ? 'incoming' : 'outgoing',
                'amount' => $this->money(abs($this->cents($adjustment->variance_amount))),
                'posted_at' => $adjustment->posted_at?->toIso8601String(),
                'recorded_by' => ApiPresenter::fullName($adjustment->adjustedBy?->first_name, $adjustment->adjustedBy?->last_name),
                'note' => $adjustment->reason,
            ]);
        $reversals = TreasuryMovementReversal::query()->with('reversedBy:id,first_name,last_name')
            ->where('store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->get()
            ->map(fn (TreasuryMovementReversal $reversal): array => [
                'id' => 'treasury_movement_reversal-'.$reversal->id,
                'type' => 'movement_reversal',
                'reference' => $reversal->reference,
                'movement_id' => null,
                'reversed_by' => null,
                'reverses_reference' => $reversal->original_reference,
                'signed_amount' => $this->money($this->cents($reversal->store_signed_amount)),
                'direction' => $this->cents($reversal->store_signed_amount) >= 0 ? 'incoming' : 'outgoing',
                'amount' => $this->money(abs($this->cents($reversal->store_signed_amount))),
                'posted_at' => $reversal->posted_at?->toIso8601String(),
                'recorded_by' => ApiPresenter::fullName($reversal->reversedBy?->first_name, $reversal->reversedBy?->last_name),
                'note' => $reversal->reason,
            ]);

        return $withdrawals->concat($fundings)->concat($varianceAdjustments)->concat($reversals)
            ->sortBy(fn (array $movement): string => $movement['posted_at'].'-'.$movement['reference'])
            ->values()
            ->all();
    }

    /**
     * The management movements of a site with the clock time that its home page shows.
     *
     * @return array<int, array<string, mixed>>
     *
     * @scramble-return list<array{
     *     id: string, type: 'treasury_withdrawal'|'site_cash_funding'|'treasury_variance_adjustment'|'movement_reversal',
     *     reference: string, movement_id: int|null, reversed_by: string|null, reverses_reference?: string,
     *     signed_amount: string, direction: 'incoming'|'outgoing', amount: string, posted_at: string|null,
     *     recorded_by: string, note: string|null, time: string
     * }>
     */
    private function timedManagementMovements(Store $store, CarbonImmutable $start, string $asOfSql): array
    {
        return array_map(fn (array $movement): array => $movement + [
            'time' => $movement['posted_at'] ? CarbonImmutable::parse($movement['posted_at'])->setTimezone(BusinessDay::timezone())->format('H:i') : '',
        ], $this->siteManagementMovements($store, $start, $asOfSql));
    }

    /**
     * The book balance a count reconciles with: its calculated snapshot, or, once an active
     * (unreversed) variance adjustment closed its difference, the counted cash itself.
     */
    private function countSnapshotCents(TreasuryCashCount $count, ?TreasuryVarianceAdjustment $adjustment): int
    {
        return $adjustment
            ? $this->cents($count->actual_amount)
            : $this->cents($count->calculated_amount);
    }

    private function activeVarianceAdjustment(int $countId): ?TreasuryVarianceAdjustment
    {
        return TreasuryVarianceAdjustment::query()
            ->where('treasury_cash_count_id', $countId)
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('treasury_movement_reversals')
                ->where('original_source_type', 'treasury_variance_adjustment')
                ->whereColumn('original_source_id', 'treasury_variance_adjustments.id'))
            ->orderByDesc('id')
            ->first();
    }

    private function managementReference(string $type, int $sourceId): ?string
    {
        $model = $type === 'treasury_movement_reversal'
            ? TreasuryMovementReversal::class
            : (self::OPERATION_SOURCES[$type][0] ?? null);

        return $model === null ? null : $model::query()->whereKey($sourceId)->value('reference');
    }

    /**
     * The movement of each source in the cash of this place.
     *
     * @param  array<string, list<int>>  $sources  the ids of each kind of source
     * @return array<string, int> by "kind-id"
     */
    private function storeLegIds(array $sources, int $storeId): array
    {
        $legs = $this->ofSources(TreasuryMovement::query()->where('store_id', $storeId), 'source', $sources);

        return $legs?->get(['id', 'source_type', 'source_id'])
            ->mapWithKeys(fn (TreasuryMovement $leg): array => [$leg->source_type.'-'.$leg->source_id => $leg->id])->all() ?? [];
    }

    /**
     * The reversal that took each source back.
     *
     * @param  array<string, list<int>>  $sources  the ids of each kind of source
     * @return array<string, string> by "kind-id"
     */
    private function reversalReferences(array $sources): array
    {
        $reversals = $this->ofSources(TreasuryMovementReversal::query(), 'original_source', $sources);

        return $reversals?->get(['reference', 'original_source_type', 'original_source_id'])
            ->mapWithKeys(fn (TreasuryMovementReversal $reversal): array => [$reversal->original_source_type.'-'.$reversal->original_source_id => $reversal->reference])->all() ?? [];
    }

    /**
     * Asks for the rows of all these sources at once, or for nothing when there is none.
     *
     * @param  array<string, list<int>>  $sources  the ids of each kind of source
     */
    private function ofSources(Builder $query, string $column, array $sources): ?Builder
    {
        $sources = array_filter($sources);

        return $sources === [] ? null : $query->where(function (Builder $any) use ($column, $sources): void {
            foreach ($sources as $kind => $ids) {
                $any->orWhere(fn (Builder $one) => $one->where($column.'_type', $kind)->whereIntegerInRaw($column.'_id', $ids));
            }
        });
    }

    /** @return array<string, mixed> */
    public function adminCounts(?string $from, ?string $to, ?int $storeId): array
    {
        $this->assertDateRange($from, $to);
        $query = TreasuryCashCount::query()->with(['store:id,name,kind', 'countedBy:id,first_name,last_name']);
        if ($from !== null) {
            $query->where('counted_at', '>=', BusinessDay::fromDate($from)->startUtc());
        }
        if ($to !== null) {
            $query->where('counted_at', '<', BusinessDay::fromDate($to)->endUtc());
        }
        if ($storeId !== null) {
            $query->where('store_id', $storeId);
        }

        return ['counts' => $query->orderByDesc('counted_at')->limit(200)->get()->map(fn (TreasuryCashCount $count): array => CashCountResource::make($count)->resolve())->all()];
    }

    /** @return array<string, mixed> */
    public function adminCount(int $countId): array
    {
        $count = TreasuryCashCount::query()->with(['store:id,name,kind', 'countedBy:id,first_name,last_name'])->findOrFail($countId);

        return ['count' => CashCountResource::make($count)->resolve()];
    }

    /** @return array<string, mixed> */
    private function dailyTreasury(Store $store, BusinessDay $day, CarbonImmutable $asOf): array
    {
        $start = $day->startUtc();
        $asOfSql = $asOf->format('Y-m-d H:i:s');
        $opening = $this->movementCents(TreasuryMovement::query()->where('store_id', $store->id)->where('posted_at', '<', $start->format('Y-m-d H:i:s')));
        $movements = TreasuryMovement::query()
            ->with('recordedBy:id,first_name,last_name')
            ->where('store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->orderBy('posted_at')->orderBy('id')->get();
        $incoming = $movements->sum(fn (TreasuryMovement $movement): int => max(0, $this->cents($movement->signed_amount)));
        $outgoing = $movements->sum(fn (TreasuryMovement $movement): int => max(0, -$this->cents($movement->signed_amount)));
        $balance = $opening + $incoming - $outgoing;
        $counts = TreasuryCashCount::query()->with(['store:id,name,kind', 'countedBy:id,first_name,last_name'])
            ->where('store_id', $store->id)
            ->where('counted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('counted_at', '<=', $asOfSql)
            ->orderBy('counted_at')->orderBy('id')->get();
        $latestCountModel = $this->latestCountThrough($store, $asOfSql);
        $papers = $this->papersOf($movements);

        return [
            'store' => ApiPresenter::storeRef($store),
            'date' => $day->date(),
            'timezone' => BusinessDay::timezone(),
            'as_of' => $asOf->setTimezone(BusinessDay::timezone())->toIso8601String(),
            'opening_balance' => $this->money($opening),
            'incoming_amount' => $this->money($incoming),
            'outgoing_amount' => $this->money($outgoing),
            'calculated_balance' => $this->money($balance),
            'movements' => $movements->map(fn (TreasuryMovement $movement): array => TreasuryMovementResource::make($movement, $papers[$movement->id])->resolve())->all(),
            'management_movements' => $this->siteManagementMovements($store, $start, $asOfSql),
            'counts' => $counts->map(fn (TreasuryCashCount $count): array => CashCountResource::make($count)->resolve())->all(),
            'latest_count' => $latestCountModel ? CashCountResource::make($latestCountModel)->resolve() : null,
        ];
    }

    /**
     * What took a movement back, or what it takes back, read once for all of them.
     *
     * @param  Collection<int, TreasuryMovement>  $movements
     * @return array<int, array{reversal: TreasuryMovementReversal|null, reversed_by: string|null, void_reason: string|null}> by the movement's id
     */
    private function papersOf(Collection $movements): array
    {
        // The movement that gives a voided expense back carries the expense's own source, and no reversal paper.
        [$voids, $others] = $movements->partition('movement_type', 'store_expense_reversal');
        [$reversing, $plain] = $others->partition('source_type', 'treasury_movement_reversal');
        $reasons = $voids->isEmpty() ? [] : StoreExpenseCorrection::query()->whereIn('store_expense_id', $voids->pluck('source_id'))
            ->where('amount_after', 0)->orderByDesc('id')->pluck('reason', 'store_expense_id');
        $reversals = $reversing->isEmpty() ? [] : TreasuryMovementReversal::query()->findMany($reversing->pluck('source_id'))->keyBy('id');
        $reversedBy = $this->reversalReferences($plain->groupBy('source_type')->map(fn (Collection $ofKind): array => $ofKind->pluck('source_id')->all())->all());
        $none = ['reversal' => null, 'reversed_by' => null, 'void_reason' => null];

        return $voids->mapWithKeys(fn (TreasuryMovement $movement): array => [$movement->id => ['void_reason' => $reasons[$movement->source_id] ?? null] + $none])
            ->union($reversing->mapWithKeys(fn (TreasuryMovement $movement): array => [$movement->id => ['reversal' => $reversals[$movement->source_id] ?? null] + $none]))
            ->union($plain->mapWithKeys(fn (TreasuryMovement $movement): array => [$movement->id => ['reversed_by' => $reversedBy[$movement->source_type.'-'.$movement->source_id] ?? null] + $none]))
            ->all();
    }

    /**
     * Exact integer-cent 3-section daily treasury reconciliation for the Design B workbench.
     * Reuses the same local-day half-open boundary and signed-ledger authority as dailyTreasury().
     *
     * @return array<string, mixed>
     */
    public function workbenchSiteTreasury(Store $store, CarbonImmutable $asOf): array
    {
        $start = BusinessDay::containing($asOf)->startUtc();
        $asOfSql = $asOf->utc()->format('Y-m-d H:i:s');
        $startSql = $start->format('Y-m-d H:i:s');

        $opening = $this->movementCents(
            TreasuryMovement::query()->where('store_id', $store->id)->where('posted_at', '<', $startSql)
        );
        $movements = TreasuryMovement::query()
            ->with('recordedBy:id,first_name,last_name')
            ->where('store_id', $store->id)
            ->where('posted_at', '>=', $startSql)
            ->where('posted_at', '<=', $asOfSql)
            ->orderBy('posted_at')
            ->orderBy('id')
            ->get();

        $incoming = $movements->sum(fn (TreasuryMovement $movement): int => max(0, $this->cents($movement->signed_amount)));
        $outgoing = $movements->sum(fn (TreasuryMovement $movement): int => max(0, -$this->cents($movement->signed_amount)));
        $balance = $opening + $incoming - $outgoing;

        $latestCountModel = $this->latestCountThrough($store, $asOfSql);
        $latestCount = $latestCountModel ? CashCountResource::make($latestCountModel)->resolve() : null;
        $cashCountStatus = $this->buildCashCountStatus($latestCountModel, $balance, $latestCountModel ? $this->activeVarianceAdjustment($latestCountModel->id) : null);

        // Keep both legs in cash history on their posting days. A voided debit
        // belongs in other outflows, outside the site's operating expenses.
        $expenseIds = $movements->where('movement_type', 'store_expense')->pluck('source_id');
        $voided = $expenseIds->isEmpty() ? collect() : StoreExpense::whereNotNull('voided_at')->whereIntegerInRaw('id', $expenseIds)->pluck('id')->flip();
        $isOnline = $store->system_key === 'online-store';
        $netManagementImpact = 0;

        $settlementIds = $movements
            ->where('movement_type', 'branch_settlement_sent')
            ->pluck('source_id')
            ->filter()
            ->unique()
            ->values()
            ->all();
        $settlementMap = $settlementIds !== []
            ? BranchSettlement::query()->with('branchStore:id,name,kind')->whereIn('id', $settlementIds)->get()->keyBy('id')
            : collect();

        $managementMovements = $this->timedManagementMovements($store, $start, $asOfSql);
        $managementReferences = collect($managementMovements)->pluck('reference', 'id')->all();

        if ($isOnline) {
            $recordedCashInflows = 0;
            $directShippingRefunds = 0;
            $operatingExpenses = 0;
            $otherNonSettlementOutflows = 0;
            $paidToBranchesToday = 0;
            $settlementPaymentsToday = [];

            foreach ($movements as $movement) {
                $signed = $this->cents($movement->signed_amount);
                $type = (string) $movement->movement_type;

                if (in_array($type, self::SITE_MANAGEMENT_MOVEMENT_TYPES, true)) {
                    $netManagementImpact += $signed;
                } elseif ($type === 'branch_settlement_sent' && $signed < 0) {
                    $debit = -$signed;
                    $paidToBranchesToday += $debit;
                    $settlement = $settlementMap->get($movement->source_id);
                    $settlementPaymentsToday[] = [
                        'id' => $movement->id,
                        'settlement_id' => $movement->source_id,
                        'reference' => $settlement ? $settlement->reference() : 'BS-'.str_pad((string) $movement->source_id, 4, '0', STR_PAD_LEFT),
                        'branch_id' => $settlement?->branch_store_id,
                        'branch_name' => $settlement?->branchStore?->name ?? '',
                        'time' => $movement->posted_at?->setTimezone(BusinessDay::timezone())->format('H:i') ?? '',
                        'posted_at' => $movement->posted_at?->toIso8601String(),
                        'amount' => $this->money($debit),
                    ];
                } elseif ($signed >= 0) {
                    $recordedCashInflows += $signed;
                } elseif ($type === 'customer_return_refund') {
                    $directShippingRefunds += -$signed;
                } elseif ($type === 'vendor_invoice_payment' || ($type === 'store_expense' && ! $voided->has($movement->source_id))) {
                    $operatingExpenses += -$signed;
                } else {
                    $otherNonSettlementOutflows += -$signed;
                }
            }

            $subtotalBeforeBranchSettlements = $opening
                + $recordedCashInflows
                - $directShippingRefunds
                - $operatingExpenses
                - $otherNonSettlementOutflows;

            $treasury = [
                'kind' => 'online',
                'opening_balance' => $this->money($opening),
                'recorded_cash_inflows' => $this->money($recordedCashInflows),
                'direct_shipping_refunds' => $this->money($directShippingRefunds),
                'operating_expenses' => $this->money($operatingExpenses),
                'other_non_settlement_outflows' => $this->money($otherNonSettlementOutflows),
                'subtotal_before_branch_settlements' => $this->money($subtotalBeforeBranchSettlements),
                /** @var list<array{
                 *     id: int, settlement_id: int, reference: string, branch_id: int|null, branch_name: string,
                 *     time: string, posted_at: string|null, amount: string
                 * }> */
                'settlement_payments_today' => $settlementPaymentsToday,
                'paid_to_branches_today' => $this->money($paidToBranchesToday),
                'net_management_impact' => $this->money($netManagementImpact),
                'management_movements' => $managementMovements,
                'total_inflows' => $this->money($incoming),
                'total_outflows' => $this->money($outgoing),
                'calculated_balance' => $this->money($balance),
            ];
        } else {
            $posSales = 0;
            $otherBranchInflows = 0;
            $posReturns = 0;
            $operatingExpenses = 0;
            $otherBranchOutflows = 0;
            $onlineSettlementsReceived = 0;
            $onlineReturnsPaid = 0;

            foreach ($movements as $movement) {
                $signed = $this->cents($movement->signed_amount);
                $type = (string) $movement->movement_type;

                if (in_array($type, self::SITE_MANAGEMENT_MOVEMENT_TYPES, true)) {
                    $netManagementImpact += $signed;
                } elseif ($type === 'branch_settlement_receipt' && $signed >= 0) {
                    $onlineSettlementsReceived += $signed;
                } elseif ($type === 'pos_sale' && $signed >= 0) {
                    $posSales += $signed;
                } elseif ($signed >= 0) {
                    $otherBranchInflows += $signed;
                } elseif ($type === 'customer_return_refund') {
                    $onlineReturnsPaid += -$signed;
                } elseif ($type === 'pos_return_refund') {
                    $posReturns += -$signed;
                } elseif ($type === 'vendor_invoice_payment' || ($type === 'store_expense' && ! $voided->has($movement->source_id))) {
                    $operatingExpenses += -$signed;
                } else {
                    $otherBranchOutflows += -$signed;
                }
            }

            $netPosSales = $posSales - $posReturns;
            $branchSubtotalBeforeOnline = $opening
                + $posSales
                + $otherBranchInflows
                - $posReturns
                - $operatingExpenses
                - $otherBranchOutflows;
            $netOnlineImpact = $onlineSettlementsReceived - $onlineReturnsPaid;

            $treasury = [
                'kind' => 'branch',
                'opening_balance' => $this->money($opening),
                'pos_sales' => $this->money($posSales),
                'other_branch_inflows' => $this->money($otherBranchInflows),
                'pos_returns' => $this->money($posReturns),
                'net_pos_sales' => $this->money($netPosSales),
                'operating_expenses' => $this->money($operatingExpenses),
                'other_branch_outflows' => $this->money($otherBranchOutflows),
                'branch_subtotal_before_online' => $this->money($branchSubtotalBeforeOnline),
                'online_settlements_received' => $this->money($onlineSettlementsReceived),
                'online_returns_paid' => $this->money($onlineReturnsPaid),
                'net_online_impact' => $this->money($netOnlineImpact),
                'net_management_impact' => $this->money($netManagementImpact),
                'management_movements' => $managementMovements,
                'total_inflows' => $this->money($incoming),
                'total_outflows' => $this->money($outgoing),
                'calculated_balance' => $this->money($balance),
            ];
        }

        $running = $opening;
        $paidFor = $this->paidFor($movements);
        $papers = $this->papersOf($movements);

        return [
            'treasury' => $treasury,
            'latest_count' => $latestCount,
            'cash_count_status' => $cashCountStatus,
            'movements' => $movements->map(function (TreasuryMovement $movement) use ($settlementMap, $managementReferences, $paidFor, $papers, &$running): array {
                $running += $this->cents($movement->signed_amount);

                return WorkbenchMovementResource::make(
                    $movement,
                    $papers[$movement->id],
                    $movement->movement_type === 'branch_settlement_sent' ? $settlementMap->get($movement->source_id) : null,
                    $managementReferences[$movement->movement_type.'-'.$movement->source_id]
                        ?? $this->managementReference((string) $movement->movement_type, (int) $movement->source_id),
                    $paidFor[$movement->source_type.'-'.$movement->source_id] ?? [null, null],
                )->resolve() + ['balance_after' => $this->money($running)];
            })->all(),
        ];
    }

    /**
     * What the expenses and vendor payments among these movements paid for: the number that their own page shows, and
     * the expense's words or the vendor's name. Reversals of an expense carry the expense's id.
     *
     * @param  Collection<int, TreasuryMovement>  $movements
     * @return array<string, array{string, ?string}>
     */
    private function paidFor(Collection $movements): array
    {
        $ids = fn (string $source): Collection => $movements->where('source_type', $source)->pluck('source_id')->unique();
        $expenses = $ids('store_expense')->isEmpty() ? collect() : StoreExpense::query()->whereKey($ids('store_expense'))->get(['id', 'description'])
            ->mapWithKeys(fn (StoreExpense $expense): array => ['store_expense-'.$expense->id => [StoreExpense::numberOf($expense->id), $expense->description]]);
        $payments = $ids('vendor_invoice_payment')->isEmpty() ? collect() : VendorInvoicePayment::query()->whereKey($ids('vendor_invoice_payment'))->with('invoice.vendor:id,name')->get(['id', 'vendor_invoice_id'])
            ->mapWithKeys(fn (VendorInvoicePayment $payment): array => ['vendor_invoice_payment-'.$payment->id => [VendorInvoice::numberOf($payment->vendor_invoice_id), $payment->invoice?->vendor?->name]]);

        return [...$expenses->all(), ...$payments->all()];
    }

    private function latestCountThrough(Store $store, string $asOfSql): ?TreasuryCashCount
    {
        return $this->latestCountQuery($store->id, $asOfSql)
            ->with(['store:id,name,kind', 'countedBy:id,first_name,last_name'])
            ->first();
    }

    /** The single definition of a site's latest cash count, shared by reports and variance adjustment. */
    private function latestCountQuery(int $storeId, string $asOfSql): Builder
    {
        return TreasuryCashCount::query()
            ->where('store_id', $storeId)
            ->where('counted_at', '<=', $asOfSql)
            ->orderByDesc('counted_at')
            ->orderByDesc('id');
    }

    /** @return array<string, mixed> */
    private function buildCashCountStatus(?TreasuryCashCount $latestCount, int $currentCalculatedCents, ?TreasuryVarianceAdjustment $adjustment): array
    {
        if (! $latestCount) {
            return [
                'state' => 'none',
                'current_diff' => null,
                'balance_changed_since_count' => false,
                'has_alert' => false,
            ];
        }

        // Movements recorded against the count itself (its active variance adjustment and a
        // withdrawal that consumed it) keep the count current instead of making it stale.
        $linkedWithdrawalCents = $this->cents(TreasuryWithdrawal::query()
            ->where('treasury_cash_count_id', $latestCount->id)
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('treasury_movement_reversals')
                ->where('original_source_type', 'treasury_withdrawal')
                ->whereColumn('original_source_id', 'treasury_withdrawals.id'))
            ->sum('amount'));
        $countedCents = $this->cents($latestCount->actual_amount) - $linkedWithdrawalCents;
        $calculatedAtCountCents = $this->countSnapshotCents($latestCount, $adjustment) - $linkedWithdrawalCents;
        $currentDiffCents = $countedCents - $currentCalculatedCents;
        $balanceChanged = $currentCalculatedCents !== $calculatedAtCountCents;
        $varianceCents = $countedCents - $calculatedAtCountCents;
        $sinceCount = [
            'counted_balance' => $this->money($countedCents),
            'variance_at_count' => $this->money($varianceCents),
            'change_since_count' => $this->money($currentCalculatedCents - $calculatedAtCountCents),
        ];

        // A sale after a matching count is the day's work. Only a count that was short or over asks for somebody (#404).
        if ($balanceChanged) {
            return [
                'state' => 'stale',
                ...$sinceCount,
                'current_diff' => $this->money($currentDiffCents),
                'balance_changed_since_count' => true,
                'has_alert' => $varianceCents !== 0,
            ];
        }

        if ($currentDiffCents === 0) {
            return [
                'state' => 'matched',
                ...$sinceCount,
                'current_diff' => '0.00',
                'balance_changed_since_count' => false,
                'has_alert' => false,
            ];
        }

        return [
            'state' => 'mismatch',
            ...$sinceCount,
            'current_diff' => $this->money($currentDiffCents),
            'balance_changed_since_count' => false,
            'has_alert' => true,
        ];
    }

    /** @return array{0: array<int, array<string, mixed>>, 1: array<int, array<string, mixed>>} */
    private function settlementData(User $actor, ?Store $selectedStore, CarbonImmutable $start, CarbonImmutable $endExclusive, CarbonImmutable $asOf): array
    {
        $asOfSql = $asOf->format('Y-m-d H:i:s');
        $branchIds = match ($actor->type) {
            'store-manager' => [$selectedStore?->id],
            'admin' => $selectedStore?->kind === 'physical' ? [$selectedStore->id] : null,
            default => null,
        };
        $settlementQuery = BranchSettlement::query()->with([
            'branchStore:id,name,kind', 'onlineStore:id,name,kind',
            'events.recordedBy:id,first_name,last_name',
            'events.actualRecipient:id,first_name,last_name',
            'events.receivedAtStore:id,name,kind',
        ])->where('sent_at', '<=', $asOfSql);
        if ($actor->type === 'online-manager') {
            $settlementQuery->where('online_store_id', $selectedStore?->id);
        } elseif ($branchIds !== null) {
            $settlementQuery->whereIn('branch_store_id', array_filter($branchIds));
        } elseif ($actor->type === 'admin' && $selectedStore?->system_key === 'online-store') {
            $settlementQuery->where('online_store_id', $selectedStore->id);
        }
        $settlements = $settlementQuery->get()->filter(function (BranchSettlement $settlement) use ($start, $endExclusive, $asOf): bool {
            if ($settlement->sent_at >= $start && $settlement->sent_at < $endExclusive) {
                return true;
            }

            return $settlement->events->contains(fn (BranchSettlementEvent $event): bool => $event->created_at <= $asOf && $event->created_at >= $start && $event->created_at < $endExclusive);
        })->map(fn (BranchSettlement $settlement): array => ReportedSettlementResource::make($settlement, $asOf)->resolve())->values()->all();

        $receivableStoreIds = $branchIds ?? Store::query()->where('kind', 'physical')->pluck('id')->all();
        if ($actor->type === 'admin' && $selectedStore?->system_key === 'online-store') {
            $receivableStoreIds = Store::query()->where('kind', 'physical')->pluck('id')->all();
        }
        $receivableRows = [];
        foreach (array_filter($receivableStoreIds) as $branchId) {
            $accrued = $this->sumColumn(CustomerReturnVisit::query()
                ->where('store_id', $branchId)->where('status', 'confirmed')->where('confirmed_at', '<=', $asOfSql), 'actual_paid');
            $received = $this->sumColumn(BranchSettlementEvent::query()
                ->where('event_type', 'receipt')
                ->where('created_at', '<=', $asOfSql)
                ->whereHas('settlement', fn (Builder $query) => $query->where('branch_store_id', $branchId)), 'amount');
            $blocked = 0;
            $inTransit = 0;
            $underReview = 0;
            foreach (BranchSettlement::query()->where('branch_store_id', $branchId)->where('sent_at', '<=', $asOfSql)->with('events')->get() as $settlement) {
                $currentEvents = $settlement->events->filter(fn (BranchSettlementEvent $event): bool => $event->created_at <= $asOf);
                $receivedBySettlement = $currentEvents->where('event_type', 'receipt')->sum(fn (BranchSettlementEvent $event): int => $this->cents($event->amount));
                $released = $currentEvents->where('event_type', 'shortfall_release')->sum(fn (BranchSettlementEvent $event): int => $this->cents($event->amount));
                $outstanding = max(0, $this->cents($settlement->sent_amount) - $receivedBySettlement - $released);
                $blocked += $outstanding;
                if ($outstanding > 0 && ! $currentEvents->contains('event_type', 'receipt')) {
                    $inTransit += $outstanding;
                } elseif ($outstanding > 0) {
                    $underReview += $outstanding;
                }
            }
            $branch = Store::query()->find($branchId);
            $receivableRows[] = [
                'store' => ApiPresenter::storeRef($branch),
                'accrued_amount' => $this->money($accrued),
                'received_amount' => $this->money($received),
                'receivable_amount' => $this->money(max(0, $accrued - $received)),
                'blocked_amount' => $this->money($blocked),
                'in_transit_amount' => $this->money($inTransit),
                'under_review_amount' => $this->money($underReview),
            ];
        }

        return [$receivableRows, $settlements];
    }

    /** @return array<string, mixed> */
    private function expenses(?Store $selectedStore, CarbonImmutable $start, CarbonImmutable $endExclusive): array
    {
        $expenses = StoreExpense::query()->active()->with(['store:id,name,kind', 'order:id,order_number,placed_at,created_at'])
            ->when($selectedStore, fn (Builder $query) => $query->where('store_id', $selectedStore->id))
            ->where('paid_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('paid_at', '<', $endExclusive->format('Y-m-d H:i:s'))
            ->orderBy('paid_at')->get();
        $payments = VendorInvoicePayment::query()->with(['invoice.store:id,name,kind', 'invoice.vendor:id,name'])
            ->when($selectedStore, fn (Builder $query) => $query->whereHas('invoice',
                fn (Builder $invoice) => $invoice->where('store_id', $selectedStore->id)))
            ->where('paid_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('paid_at', '<', $endExclusive->format('Y-m-d H:i:s'))
            ->orderBy('paid_at')->get();

        return [
            'expense_total' => $this->money($expenses->sum(fn (StoreExpense $expense): int => $this->cents($expense->amount))),
            'vendor_payment_total' => $this->money($payments->sum(fn (VendorInvoicePayment $payment): int => $this->cents($payment->amount))),
            'items' => $expenses->map(fn (StoreExpense $expense): array => [
                'kind' => 'expense', 'id' => $expense->id, 'description' => $expense->description,
                'order_number' => $expense->orderNumber(),
                'amount' => $this->money($this->cents($expense->amount)), 'paid_at' => $expense->paid_at?->toIso8601String(),
                'store' => ApiPresenter::storeRef($expense->store),
            ])->concat($payments->map(fn (VendorInvoicePayment $payment): array => [
                'kind' => 'vendor_payment', 'id' => $payment->id, 'description' => $payment->invoice?->vendor?->name ?? 'Vendor payment',
                'amount' => $this->money($this->cents($payment->amount)), 'paid_at' => $payment->paid_at?->toIso8601String(),
                'store' => ApiPresenter::storeRef($payment->invoice?->store),
            ]))->sortBy('paid_at')->values()->all(),
        ];
    }

    /** @return array{0: ?Store, 1: ?Store} */
    private function actorStores(User $actor): array
    {
        if ($actor->type === 'admin') {
            return [Store::query()->where('system_key', 'online-store')->first(), null];
        }

        $store = $actor->storeManager?->store;
        if (! $store) {
            throw new HttpException(403, 'This manager is not assigned to a store.');
        }
        if ($actor->type === 'online-manager') {
            if ($store->system_key !== 'online-store') {
                throw new HttpException(403, 'This manager is not assigned to the online store.');
            }

            return [$store, $store];
        }
        if ($actor->type === 'store-manager') {
            if ($store->kind !== 'physical') {
                throw new HttpException(403, 'This manager is not assigned to a physical branch.');
            }

            return [Store::query()->where('system_key', 'online-store')->first(), $store];
        }

        throw new HttpException(403, 'A back-office account is required.');
    }

    private function assertDateRange(?string $from, ?string $to): void
    {
        if ($from !== null) {
            $this->assertDate($from);
        }
        if ($to !== null) {
            $this->assertDate($to);
        }
        if ($from !== null && $to !== null && $from > $to) {
            throw new HttpException(422, 'The report start date must be on or before the end date.');
        }
    }

    private function assertDate(string $date): void
    {
        if (BusinessDay::fromDate($date)->date() !== $date) {
            throw new HttpException(422, 'A valid local date is required.');
        }
    }

    private function movementCents(Builder $query): int
    {
        // The plain numbers: a year has thousands of movements, and making a model of each takes longer than reading them.
        return $query->toBase()->pluck('signed_amount')->sum(fn (int|float|string $amount): int => $this->cents($amount));
    }

    private function balanceThrough(int $storeId, CarbonImmutable $asOf): int
    {
        return $this->movementCents(TreasuryMovement::query()->where('store_id', $storeId)->where('posted_at', '<=', $asOf->format('Y-m-d H:i:s')));
    }

    /** @param array<int, int> $storeIds */
    private function lockStoresInOrder(array $storeIds)
    {
        $storeIds = array_values(array_unique(array_map('intval', $storeIds)));
        sort($storeIds, SORT_NUMERIC);

        if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
            // SQLite ignores FOR UPDATE. Reserve its database-wide writer lock
            // before any transactional read to prevent a read-to-write race.
            foreach ($storeIds as $storeId) {
                DB::table('stores')->where('id', $storeId)->update(['updated_at' => DB::raw('updated_at')]);
            }
        }

        return Store::query()->whereIn('id', $storeIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
    }

    private function sumColumn(Builder $query, string $column): int
    {
        return $query->get([$column])->sum(fn ($row): int => $this->cents($row->{$column}));
    }

    private function cents(int|float|string|null $amount): int
    {
        return Money::cents($amount);
    }

    private function money(int $cents): string
    {
        return Money::text($cents);
    }
}

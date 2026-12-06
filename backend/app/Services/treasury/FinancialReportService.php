<?php

namespace App\Services\treasury;

use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Models\Cart;
use App\Models\CustomerReturnVisit;
use App\Models\InStoreSale;
use App\Models\ManagementTreasury;
use App\Models\ManagementTreasuryDeposit;
use App\Models\ManagementTreasurySpending;
use App\Models\Store;
use App\Models\StoreExpense;
use App\Models\SystemNotification;
use App\Models\TreasuryCashCount;
use App\Models\TreasuryFunding;
use App\Models\TreasuryMovement;
use App\Models\TreasuryMovementReversal;
use App\Models\TreasuryVarianceAdjustment;
use App\Models\TreasuryWithdrawal;
use App\Models\User;
use App\Models\VendorInvoicePayment;
use App\Support\ApiPresenter;
use Carbon\CarbonImmutable;
use Illuminate\Database\ConcurrencyErrorDetector;
use Illuminate\Database\Eloquent\Builder;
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

    private string $timezone;

    public function __construct()
    {
        $this->timezone = (string) config('app.timezone', 'UTC');
    }

    /** @return array<string, mixed> */
    public function report(User $actor, string $from, string $to, ?int $storeId = null): array
    {
        $this->assertDateRange($from, $to);
        $start = CarbonImmutable::createFromFormat('!Y-m-d', $from, $this->timezone);
        $endExclusive = CarbonImmutable::createFromFormat('!Y-m-d', $to, $this->timezone)->addDay();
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
            $onlineOrders = Cart::query()
                ->whereRaw('COALESCE(placed_at, created_at) >= ?', [$start->format('Y-m-d H:i:s')])
                ->whereRaw('COALESCE(placed_at, created_at) < ?', [$endExclusive->format('Y-m-d H:i:s')])
                ->orderByRaw('COALESCE(placed_at, created_at)')
                ->get()
                ->filter(fn (Cart $cart): bool => ! in_array(ApiPresenter::normalizeOrderStatus($cart->status), ['cart', 'cancelled'], true))
                ->values();
        }

        $posQuery = InStoreSale::query()
            ->with('store:id,name')
            ->where('confirmed_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('confirmed_at', '<', $endExclusive->format('Y-m-d H:i:s'));
        if ($includePosSales && $selectedStore?->kind === 'physical') {
            $posQuery->where('store_id', $selectedStore->id);
        } elseif (! $includePosSales) {
            $posQuery->whereRaw('1 = 0');
        }
        $posSales = $posQuery->orderBy('confirmed_at')->get();

        $refundQuery = TreasuryMovement::query()
            ->with(['store:id,name', 'recordedBy:id,first_name,last_name'])
            ->where('movement_type', 'customer_return_refund')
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
        $refundCents = $refundMovements->sum(fn (TreasuryMovement $movement): int => abs($this->cents($movement->signed_amount)));
        $refunds = $refundMovements->map(fn (TreasuryMovement $movement): array => [
            'id' => $movement->source_id,
            'order_number' => $returnVisits->get($movement->source_id)?->order?->order_number,
            'amount' => $this->money(abs($this->cents($movement->signed_amount))),
            'refunded_at' => $movement->posted_at?->toIso8601String(),
            'store' => ['id' => $movement->store_id, 'name' => $movement->store?->name],
            'recorded_by' => ApiPresenter::fullName($movement->recordedBy?->first_name, $movement->recordedBy?->last_name),
        ])->all();

        $sales = collect();
        foreach ($onlineOrders as $cart) {
            $sales->push([
                'id' => $cart->id,
                'channel' => 'online',
                'reference' => $cart->order_number,
                'amount' => $this->money($this->cents($cart->total_price_after_coupon)),
                'sold_at' => ($cart->placed_at ?? $cart->created_at)?->toIso8601String(),
                'store' => $onlineStore ? ['id' => $onlineStore->id, 'name' => $onlineStore->name] : null,
            ]);
        }
        foreach ($posSales as $sale) {
            $sales->push([
                'id' => $sale->id,
                'channel' => 'in_store',
                'reference' => 'POS-'.$sale->id,
                'amount' => $this->money($this->cents($sale->total)),
                'sold_at' => $sale->confirmed_at?->toIso8601String(),
                'store' => ['id' => $sale->store_id, 'name' => $sale->store?->name],
            ]);
        }

        $settlementBalancesAsOf = CarbonImmutable::now($this->timezone)->startOfSecond();
        [$receivables, $settlements] = $this->settlementData($actor, $selectedStore, $start, $endExclusive, $settlementBalancesAsOf);

        return [
            'period' => ['from' => $from, 'to' => $to, 'timezone' => $this->timezone],
            'sales_by_channel' => [
                'online' => [
                    'sales_amount' => $includeOnlineSales ? $this->money($onlineSalesCents) : null,
                    'refunds_amount' => $this->money($refundCents),
                    'net_amount' => $includeOnlineSales ? $this->money($onlineSalesCents - $refundCents) : null,
                ],
                'in_store' => [
                    'sales_amount' => $includePosSales ? $this->money($posSalesCents) : null,
                    'refunds_amount' => '0.00',
                    'net_amount' => $includePosSales ? $this->money($posSalesCents) : null,
                ],
            ],
            'sales' => $sales->sortBy('sold_at')->values()->all(),
            'returns' => $refunds,
            'settlements' => $settlements,
            'receivables' => $receivables,
            'settlement_balances_as_of' => $settlementBalancesAsOf->toIso8601String(),
            'expenses' => $this->expenses($selectedStore, $actor, $start, $endExclusive),
        ];
    }

    /** @return array<string, mixed> */
    public function treasury(User $actor, string $date, ?int $storeId = null): array
    {
        $this->assertDateRange($date, $date);
        [$onlineStore, $assignedStore] = $this->actorStores($actor);
        if ($actor->type === 'admin') {
            if ($storeId !== null) {
                return $this->dailyTreasury(Store::query()->findOrFail($storeId), $date);
            }

            return [
                'date' => $date,
                'timezone' => $this->timezone,
                'sites' => Store::query()->where('status', 'active')->orderBy('id')->get()
                    ->map(fn (Store $store): array => $this->dailyTreasury($store, $date))
                    ->all(),
            ];
        }

        return $this->dailyTreasury($assignedStore ?? $onlineStore, $date);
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
            $countedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                SystemNotification::query()->create([
                    'audience' => 'admin',
                    'store_id' => $lockedStore->id,
                    'type' => 'financial',
                    'title' => 'فرق في عدّ الخزينة',
                    'description' => sprintf('سجّل العدّ رقم %s فرقاً قدره %s في %s.', $count->id, $this->money($varianceCents), $lockedStore->name),
                    'link' => '/admin/financial-reports?tab=treasury&countId='.$count->id,
                    'is_read' => false,
                ]);
            }

            return $count;
        }, attempts: 3);

        return ['count' => $this->mapCount($count->load(['store:id,name', 'countedBy:id,first_name,last_name'])), 'notification_created' => $actualCents !== $this->cents($count->calculated_amount)];
    }

    /** @param array<string, mixed> $data
     * @return array{count: array<string, mixed>, replayed: bool}
     */
    public function recordManagementCount(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);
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

        $existing = TreasuryCashCount::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $this->replayManagementCount($existing, $fingerprint);
        }

        $sourceStore = Store::query()->find($storeId);
        if (! $sourceStore || ! $this->isCashSite($sourceStore) || ApiPresenter::normalizeStoreStatus($sourceStore->status) !== 'active') {
            throw ValidationException::withMessages([
                'store_id' => 'Choose an active physical store or the online store COD cash account.',
            ]);
        }

        try {
            return DB::transaction(function () use ($actor, $sourceStore, $actualCents, $expectedCents, $idempotencyKey, $fingerprint): array {
                $lockedStore = $this->lockStoresInOrder([$sourceStore->id])->get($sourceStore->id);
                if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                    throw ValidationException::withMessages([
                        'store_id' => 'Choose an active physical store or the online store COD cash account.',
                    ]);
                }

                $existing = TreasuryCashCount::query()->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
                if ($existing) {
                    return $this->replayManagementCount($existing, $fingerprint);
                }

                $countedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                    SystemNotification::query()->create([
                        'audience' => 'admin',
                        'store_id' => $lockedStore->id,
                        'type' => 'financial',
                        'title' => 'فرق في عدّ الخزينة',
                        'description' => sprintf('سجّل العدّ رقم %s فرقاً قدره %s في %s.', $count->id, $this->money($actualCents - $currentCents), $lockedStore->name),
                        'link' => '/admin/financial-reports?tab=treasury&countId='.$count->id,
                        'is_read' => false,
                    ]);
                }

                return [
                    'count' => $this->mapCount($count->load(['store:id,name', 'countedBy:id,first_name,last_name'])),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            try {
                $existing = TreasuryCashCount::query()->where('idempotency_key', $idempotencyKey)->first();
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if (! $existing) {
                $this->throwIfDatabaseBusy($exception);
            }

            return $this->replayManagementCount($existing, $fingerprint);
        }
    }

    /** @param array<string, mixed> $data
     * @return array{adjustment: array<string, mixed>, replayed: bool}
     */
    public function adjustTreasuryVariance(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);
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

        $existing = TreasuryVarianceAdjustment::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $this->replayVarianceAdjustment($existing, $fingerprint);
        }

        $count = TreasuryCashCount::query()->find($countId);
        if (! $count) {
            throw ValidationException::withMessages(['count_id' => 'Choose an existing cash count.']);
        }
        $store = Store::query()->find($count->store_id);
        if (! $store || ! $this->isCashSite($store) || ApiPresenter::normalizeStoreStatus($store->status) !== 'active') {
            throw ValidationException::withMessages(['count_id' => 'The cash count must belong to an active selling site.']);
        }

        try {
            return DB::transaction(function () use ($actor, $countId, $store, $expectedCents, $reason, $idempotencyKey, $fingerprint): array {
                $lockedStore = $this->lockStoresInOrder([$store->id])->get($store->id);
                if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                    throw ValidationException::withMessages(['count_id' => 'The cash count must belong to an active selling site.']);
                }
                $count = TreasuryCashCount::query()->whereKey($countId)->lockForUpdate()->firstOrFail();
                $existing = TreasuryVarianceAdjustment::query()->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
                if ($existing) {
                    return $this->replayVarianceAdjustment($existing, $fingerprint);
                }

                if ((int) $count->store_id !== $lockedStore->id) {
                    throw ValidationException::withMessages(['count_id' => 'The cash count belongs to another site.']);
                }
                $latestCount = $this->latestCountQuery($lockedStore->id, CarbonImmutable::now($this->timezone)->format('Y-m-d H:i:s'))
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

                $postedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                SystemNotification::query()->create([
                    'audience' => $lockedStore->system_key === 'online-store' ? 'online-manager' : 'store-manager',
                    'store_id' => $lockedStore->system_key === 'online-store' ? null : $lockedStore->id,
                    'type' => 'financial',
                    'title' => 'تسوية فرق جرد الخزينة',
                    'description' => sprintf('سجّل %s تسوية فرق الجرد %s في %s بمبلغ %s. الرصيد الدفتري بعد التسوية %s. السبب: %s',
                        ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: 'مدير المتاجر',
                        $adjustment->reference,
                        $lockedStore->name,
                        ($varianceCents < 0 ? '-' : '+').$this->money(abs($varianceCents)),
                        $this->money($balanceAfter),
                        $reason,
                    ),
                    'link' => '/store/?page=financial-reports&tab=treasury&date='.$postedAt->toDateString(),
                    'is_read' => false,
                ]);

                return [
                    'adjustment' => $this->mapVarianceAdjustment($adjustment->load(['cashCount.store:id,name', 'adjustedBy:id,first_name,last_name'])),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            try {
                $existing = TreasuryVarianceAdjustment::query()->where('idempotency_key', $idempotencyKey)->first();
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if (! $existing) {
                $this->throwIfDatabaseBusy($exception);
            }

            return $this->replayVarianceAdjustment($existing, $fingerprint);
        }
    }

    /** @return array{adjustment: array<string, mixed>, replayed: bool} */
    private function replayVarianceAdjustment(TreasuryVarianceAdjustment $adjustment, string $fingerprint): array
    {
        if (! hash_equals($adjustment->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'This idempotency key was already used for a different treasury variance adjustment.');
        }

        return [
            'adjustment' => $this->mapVarianceAdjustment($adjustment->loadMissing(['cashCount.store:id,name', 'adjustedBy:id,first_name,last_name'])),
            'replayed' => true,
        ];
    }

    /** @return array<string, mixed> */
    private function mapVarianceAdjustment(TreasuryVarianceAdjustment $adjustment): array
    {
        return [
            'id' => $adjustment->id,
            'reference' => $adjustment->reference,
            'count' => $adjustment->cashCount ? $this->mapCount($adjustment->cashCount) : null,
            'site' => $adjustment->store ? $this->mapCashSite($adjustment->store) : null,
            'variance_amount' => $this->money($this->cents($adjustment->variance_amount)),
            'expected_balance' => $this->money($this->cents($adjustment->expected_balance)),
            'site_balance_before' => $this->money($this->cents($adjustment->site_balance_before)),
            'site_balance_after' => $this->money($this->cents($adjustment->site_balance_after)),
            'reason' => $adjustment->reason,
            'recorded_by' => ApiPresenter::fullName($adjustment->adjustedBy?->first_name, $adjustment->adjustedBy?->last_name),
            'posted_at' => $adjustment->posted_at?->toIso8601String(),
        ];
    }

    /** @param array<string, mixed> $data
     * @return array{reversal: array<string, mixed>, replayed: bool}
     */
    public function reverseTreasuryMovement(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);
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

        $existing = TreasuryMovementReversal::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $this->replayMovementReversal($existing, $fingerprint);
        }

        $selectedMovement = TreasuryMovement::query()->findOrFail($movementId);
        $operation = $this->reversibleOperation($selectedMovement);

        try {
            return DB::transaction(function () use ($actor, $selectedMovement, $operation, $storeExpectedCents, $managementExpectedCents, $reason, $idempotencyKey, $fingerprint): array {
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
                $existing = TreasuryMovementReversal::query()->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
                if ($existing) {
                    return $this->replayMovementReversal($existing, $fingerprint);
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

                $postedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                    SystemNotification::query()->create([
                        'audience' => $store->system_key === 'online-store' ? 'online-manager' : 'store-manager',
                        'store_id' => $store->system_key === 'online-store' ? null : $store->id,
                        'type' => 'financial',
                        'title' => 'عكس حركة خزينة الإدارة',
                        'description' => sprintf('سجّل %s القيد العكسي %s للحركة %s في %s بمبلغ %s. الرصيد الدفتري بعد العكس %s. السبب: %s',
                            ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: 'مدير المتاجر',
                            $reversal->reference,
                            $operation['reference'],
                            $store->name,
                            ($storeSignedCents < 0 ? '-' : '+').$this->money(abs($storeSignedCents)),
                            $this->money($storeAfter),
                            $reason,
                        ),
                        'link' => '/store/?page=financial-reports&tab=treasury&date='.$postedAt->toDateString(),
                        'is_read' => false,
                    ]);
                }

                return [
                    'reversal' => $this->mapMovementReversal($reversal->load(['store:id,name,kind,system_key', 'reversedBy:id,first_name,last_name'])),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            try {
                $existing = TreasuryMovementReversal::query()->where('idempotency_key', $idempotencyKey)->first();
                if ($existing) {
                    return $this->replayMovementReversal($existing, $fingerprint);
                }
                $existing = TreasuryMovementReversal::query()
                    ->where('original_source_type', $selectedMovement->source_type)
                    ->where('original_source_id', $selectedMovement->source_id)->first();
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if ($existing) {
                throw new HttpException(409, 'This treasury operation has already been reversed.');
            }

            $this->throwIfDatabaseBusy($exception);
        }
    }

    /** @return array{source_type: string, source_id: int, reference: string, store_id: ?int, management_treasury_id: ?int} */
    private function reversibleOperation(TreasuryMovement $movement): array
    {
        $sourceId = (int) $movement->source_id;
        $record = match ($movement->source_type) {
            'treasury_withdrawal' => TreasuryWithdrawal::query()->findOrFail($sourceId),
            'site_cash_funding' => TreasuryFunding::query()->findOrFail($sourceId),
            'management_treasury_spending' => ManagementTreasurySpending::query()->findOrFail($sourceId),
            'management_treasury_deposit' => ManagementTreasuryDeposit::query()->findOrFail($sourceId),
            'treasury_variance_adjustment' => TreasuryVarianceAdjustment::query()->findOrFail($sourceId),
            default => throw ValidationException::withMessages(['movement_id' => 'This treasury movement type cannot be reversed here.']),
        };

        return [
            'source_type' => $movement->source_type,
            'source_id' => $sourceId,
            'reference' => (string) $record->reference,
            'store_id' => match ($movement->source_type) {
                'treasury_withdrawal' => (int) $record->source_store_id,
                'site_cash_funding' => (int) $record->destination_store_id,
                'treasury_variance_adjustment' => (int) $record->store_id,
                default => null,
            },
            'management_treasury_id' => match ($movement->source_type) {
                'treasury_withdrawal', 'site_cash_funding' => (int) $record->management_treasury_id,
                'management_treasury_spending', 'management_treasury_deposit' => (int) $record->management_treasury_id,
                default => null,
            },
        ];
    }

    private function lockReversibleSource(TreasuryMovement $movement): void
    {
        $sourceId = (int) $movement->source_id;
        $source = match ($movement->source_type) {
            'treasury_withdrawal' => TreasuryWithdrawal::query()->whereKey($sourceId)->lockForUpdate()->firstOrFail(),
            'site_cash_funding' => TreasuryFunding::query()->whereKey($sourceId)->lockForUpdate()->firstOrFail(),
            'management_treasury_spending' => ManagementTreasurySpending::query()->whereKey($sourceId)->lockForUpdate()->firstOrFail(),
            'management_treasury_deposit' => ManagementTreasuryDeposit::query()->whereKey($sourceId)->lockForUpdate()->firstOrFail(),
            'treasury_variance_adjustment' => TreasuryVarianceAdjustment::query()->whereKey($sourceId)->lockForUpdate()->firstOrFail(),
            default => throw ValidationException::withMessages(['movement_id' => 'This treasury movement type cannot be reversed here.']),
        };
        unset($source);
    }

    /** @return array{reversal: array<string, mixed>, replayed: bool} */
    private function replayMovementReversal(TreasuryMovementReversal $reversal, string $fingerprint): array
    {
        if (! hash_equals($reversal->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'This idempotency key was already used for a different treasury movement reversal.');
        }

        return [
            'reversal' => $this->mapMovementReversal($reversal->loadMissing(['store:id,name,kind,system_key', 'reversedBy:id,first_name,last_name'])),
            'replayed' => true,
        ];
    }

    /** @return array<string, mixed> */
    private function mapMovementReversal(TreasuryMovementReversal $reversal): array
    {
        return [
            'id' => $reversal->id,
            'reference' => $reversal->reference,
            'original_movement_id' => $reversal->treasury_movement_id,
            'original_type' => $reversal->original_source_type,
            'original_reference' => $reversal->original_reference,
            'store' => $reversal->store ? $this->mapCashSite($reversal->store) : null,
            'store_signed_amount' => $reversal->store_signed_amount === null ? null : $this->money($this->cents($reversal->store_signed_amount)),
            'store_expected_balance' => $reversal->store_expected_balance === null ? null : $this->money($this->cents($reversal->store_expected_balance)),
            'store_balance_before' => $reversal->store_balance_before === null ? null : $this->money($this->cents($reversal->store_balance_before)),
            'store_balance_after' => $reversal->store_balance_after === null ? null : $this->money($this->cents($reversal->store_balance_after)),
            'management_signed_amount' => $reversal->management_signed_amount === null ? null : $this->money($this->cents($reversal->management_signed_amount)),
            'management_expected_balance' => $reversal->management_expected_balance === null ? null : $this->money($this->cents($reversal->management_expected_balance)),
            'management_balance_before' => $reversal->management_balance_before === null ? null : $this->money($this->cents($reversal->management_balance_before)),
            'management_balance_after' => $reversal->management_balance_after === null ? null : $this->money($this->cents($reversal->management_balance_after)),
            'reason' => $reversal->reason,
            'recorded_by' => ApiPresenter::fullName($reversal->reversedBy?->first_name, $reversal->reversedBy?->last_name),
            'posted_at' => $reversal->posted_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    public function managementTreasury(User $actor): array
    {
        $this->ensureAdmin($actor);
        $management = ManagementTreasury::query()->where('account_key', 'management')->firstOrFail();
        $asOfSql = CarbonImmutable::now($this->timezone)->format('Y-m-d H:i:s');
        $sites = $this->cashSites()->map(function (Store $store) use ($asOfSql): array {
            $balanceCents = $this->balanceCentsForStore($store->id);
            $latestCount = $this->latestCountThrough($store, $asOfSql);

            return [
                'store' => $this->mapCashSite($store),
                'balance' => $this->money($balanceCents),
                'latest_count' => $latestCount ? [
                    ...$this->mapCount($latestCount),
                    'adjustment_reference' => $this->activeVarianceAdjustment($latestCount->id)?->reference,
                ] : null,
                'cash_count_status' => $this->buildCashCountStatus($latestCount, $balanceCents),
            ];
        })->all();
        $movements = TreasuryWithdrawal::query()->with([
            'sourceStore:id,name,kind,system_key',
            'withdrawnBy:id,first_name,last_name',
        ])->where('management_treasury_id', $management->id)
            ->orderByDesc('posted_at')->orderByDesc('id')->limit(100)->get();

        return [
            'management' => [
                'id' => $management->id,
                'name' => $management->name,
                'balance' => $this->money($this->managementBalanceCents($management->id)),
            ],
            'sites' => $sites,
            'withdrawals' => $movements->map(fn (TreasuryWithdrawal $withdrawal): array => $this->mapWithdrawal($withdrawal))->all(),
            'movements' => $this->managementLedger($management->id),
            'spending_summary' => $this->managementSpendingSummary($management->id),
        ];
    }

    /** @param array<string, mixed> $data
     * @return array{spending: array<string, mixed>, replayed: bool}
     */
    public function spendManagementTreasury(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);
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

        $existing = ManagementTreasurySpending::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $this->replayManagementSpending($existing, $fingerprint);
        }

        try {
            return DB::transaction(function () use ($actor, $amountCents, $category, $expectedCents, $note, $idempotencyKey, $fingerprint): array {
                $management = $this->lockManagementTreasury();
                $existing = ManagementTreasurySpending::query()->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
                if ($existing) {
                    return $this->replayManagementSpending($existing, $fingerprint);
                }

                $balanceBefore = $this->managementBalanceCents($management->id);
                if ($balanceBefore !== $expectedCents) {
                    throw new HttpException(409, 'The management treasury balance changed. Refresh it before confirming the spending.');
                }
                if ($amountCents > $balanceBefore) {
                    throw ValidationException::withMessages(['amount' => 'The spending amount exceeds the available management treasury balance.']);
                }

                $postedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                    'spending' => $this->mapManagementSpending($spending->load('spentBy:id,first_name,last_name')),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            try {
                $existing = ManagementTreasurySpending::query()->where('idempotency_key', $idempotencyKey)->first();
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if (! $existing) {
                $this->throwIfDatabaseBusy($exception);
            }

            return $this->replayManagementSpending($existing, $fingerprint);
        }
    }

    /** @param array<string, mixed> $data
     * @return array{deposit: array<string, mixed>, replayed: bool}
     */
    public function depositManagementTreasury(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);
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

        $existing = ManagementTreasuryDeposit::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $this->replayManagementDeposit($existing, $fingerprint);
        }

        try {
            return DB::transaction(function () use ($actor, $amountCents, $expectedCents, $note, $idempotencyKey, $fingerprint): array {
                $management = $this->lockManagementTreasury();
                $existing = ManagementTreasuryDeposit::query()->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
                if ($existing) {
                    return $this->replayManagementDeposit($existing, $fingerprint);
                }

                $balanceBefore = $this->managementBalanceCents($management->id);
                if ($balanceBefore !== $expectedCents) {
                    throw new HttpException(409, 'The management treasury balance changed. Refresh it before confirming the deposit.');
                }

                $postedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                    'deposit' => $this->mapManagementDeposit($deposit->load('depositedBy:id,first_name,last_name')),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            try {
                $existing = ManagementTreasuryDeposit::query()->where('idempotency_key', $idempotencyKey)->first();
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if (! $existing) {
                $this->throwIfDatabaseBusy($exception);
            }

            return $this->replayManagementDeposit($existing, $fingerprint);
        }
    }

    /** @param array<string, mixed> $data
     * @return array{funding: array<string, mixed>, replayed: bool}
     */
    public function fundStoreTreasury(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);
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

        $existing = TreasuryFunding::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $this->replayStoreFunding($existing, $fingerprint);
        }

        $destinationStore = Store::query()->find($storeId);
        if (! $destinationStore || ! $this->isCashSite($destinationStore) || ApiPresenter::normalizeStoreStatus($destinationStore->status) !== 'active') {
            throw ValidationException::withMessages([
                'store_id' => 'Choose an active physical store or the online store COD cash account.',
            ]);
        }

        try {
            return DB::transaction(function () use ($actor, $destinationStore, $amountCents, $managementExpectedCents, $storeExpectedCents, $note, $idempotencyKey, $fingerprint): array {
                $lockedStore = $this->lockStoresInOrder([$destinationStore->id])->get($destinationStore->id);
                if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                    throw ValidationException::withMessages([
                        'store_id' => 'Choose an active physical store or the online store COD cash account.',
                    ]);
                }
                $management = $this->lockManagementTreasury();
                $existing = TreasuryFunding::query()->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
                if ($existing) {
                    return $this->replayStoreFunding($existing, $fingerprint);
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

                $postedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                    'funding' => $this->mapStoreFunding($funding->load(['destinationStore:id,name,kind,system_key', 'fundedBy:id,first_name,last_name'])),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            try {
                $existing = TreasuryFunding::query()->where('idempotency_key', $idempotencyKey)->first();
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if (! $existing) {
                $this->throwIfDatabaseBusy($exception);
            }

            return $this->replayStoreFunding($existing, $fingerprint);
        }
    }

    /** @param array<string, mixed> $data
     * @return array{withdrawal: array<string, mixed>, replayed: bool}
     */
    public function withdraw(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);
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

        $existing = TreasuryWithdrawal::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $this->replayWithdrawal($existing, $fingerprint);
        }

        $sourceStore = Store::query()->find($storeId);
        if (! $sourceStore || ! $this->isCashSite($sourceStore) || ApiPresenter::normalizeStoreStatus($sourceStore->status) !== 'active') {
            throw ValidationException::withMessages([
                'store_id' => 'Choose an active physical store or the online store COD cash account.',
            ]);
        }

        try {
            return DB::transaction(function () use ($actor, $sourceStore, $mode, $expectedCents, $requestedCents, $cashCountId, $note, $idempotencyKey, $fingerprint): array {
                $lockedStores = $this->lockStoresInOrder([$sourceStore->id]);
                $lockedStore = $lockedStores->get($sourceStore->id);
                if (! $lockedStore || ! $this->isCashSite($lockedStore) || ApiPresenter::normalizeStoreStatus($lockedStore->status) !== 'active') {
                    throw ValidationException::withMessages([
                        'store_id' => 'Choose an active physical store or the online store COD cash account.',
                    ]);
                }

                $management = ManagementTreasury::query()->where('account_key', 'management')->lockForUpdate()->firstOrFail();
                $existing = TreasuryWithdrawal::query()->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
                if ($existing) {
                    return $this->replayWithdrawal($existing, $fingerprint);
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
                    || $this->countSnapshotCents($cashCount) !== $expectedCents)) {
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

                $postedAt = CarbonImmutable::now($this->timezone)->startOfSecond();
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
                    'withdrawal' => $this->mapWithdrawal($withdrawal->load(['sourceStore:id,name,kind,system_key', 'withdrawnBy:id,first_name,last_name', 'cashCount.store:id,name', 'cashCount.countedBy:id,first_name,last_name'])),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            try {
                $existing = TreasuryWithdrawal::query()->where('idempotency_key', $idempotencyKey)->first();
            } catch (QueryException $lookupException) {
                $this->throwIfDatabaseBusy($lookupException);
            }
            if (! $existing) {
                $this->throwIfDatabaseBusy($exception);
            }

            return $this->replayWithdrawal($existing, $fingerprint);
        }
    }

    /** @return array<string, mixed> */
    private function replayWithdrawal(TreasuryWithdrawal $withdrawal, string $fingerprint): array
    {
        if (! hash_equals($withdrawal->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'This idempotency key was already used for a different treasury withdrawal.');
        }

        return [
            'withdrawal' => $this->mapWithdrawal($withdrawal->loadMissing([
                'sourceStore:id,name,kind,system_key',
                'withdrawnBy:id,first_name,last_name',
                'cashCount.store:id,name',
                'cashCount.countedBy:id,first_name,last_name',
            ])),
            'replayed' => true,
        ];
    }

    /** @return array{count: array<string, mixed>, replayed: bool} */
    private function replayManagementCount(TreasuryCashCount $count, string $fingerprint): array
    {
        if (! $count->request_fingerprint || ! hash_equals($count->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'This idempotency key was already used for a different treasury cash count.');
        }

        return [
            'count' => $this->mapCount($count->loadMissing(['store:id,name', 'countedBy:id,first_name,last_name'])),
            'replayed' => true,
        ];
    }

    /** @return array{spending: array<string, mixed>, replayed: bool} */
    private function replayManagementSpending(ManagementTreasurySpending $spending, string $fingerprint): array
    {
        if (! hash_equals($spending->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'This idempotency key was already used for a different management treasury spending.');
        }

        return [
            'spending' => $this->mapManagementSpending($spending->loadMissing('spentBy:id,first_name,last_name')),
            'replayed' => true,
        ];
    }

    /** @return array{deposit: array<string, mixed>, replayed: bool} */
    private function replayManagementDeposit(ManagementTreasuryDeposit $deposit, string $fingerprint): array
    {
        if (! hash_equals($deposit->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'This idempotency key was already used for a different management treasury deposit.');
        }

        return [
            'deposit' => $this->mapManagementDeposit($deposit->loadMissing('depositedBy:id,first_name,last_name')),
            'replayed' => true,
        ];
    }

    /** @return array{funding: array<string, mixed>, replayed: bool} */
    private function replayStoreFunding(TreasuryFunding $funding, string $fingerprint): array
    {
        if (! hash_equals($funding->request_fingerprint, $fingerprint)) {
            throw new HttpException(409, 'This idempotency key was already used for different store funding.');
        }

        return [
            'funding' => $this->mapStoreFunding($funding->loadMissing(['destinationStore:id,name,kind,system_key', 'fundedBy:id,first_name,last_name'])),
            'replayed' => true,
        ];
    }

    /** @return array<string, mixed> */
    private function mapManagementSpending(ManagementTreasurySpending $spending): array
    {
        return [
            'id' => $spending->id,
            'reference' => $spending->reference,
            'category' => $spending->category,
            'amount' => $this->money($this->cents($spending->amount)),
            'expected_balance' => $this->money($this->cents($spending->expected_balance)),
            'management_balance_before' => $this->money($this->cents($spending->management_balance_before)),
            'management_balance_after' => $this->money($this->cents($spending->management_balance_after)),
            'spent_by' => ApiPresenter::fullName($spending->spentBy?->first_name, $spending->spentBy?->last_name),
            'note' => $spending->note,
            'posted_at' => $spending->posted_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function mapManagementDeposit(ManagementTreasuryDeposit $deposit): array
    {
        return [
            'id' => $deposit->id,
            'reference' => $deposit->reference,
            'amount' => $this->money($this->cents($deposit->amount)),
            'expected_balance' => $this->money($this->cents($deposit->expected_balance)),
            'management_balance_before' => $this->money($this->cents($deposit->management_balance_before)),
            'management_balance_after' => $this->money($this->cents($deposit->management_balance_after)),
            'deposited_by' => ApiPresenter::fullName($deposit->depositedBy?->first_name, $deposit->depositedBy?->last_name),
            'note' => $deposit->note,
            'posted_at' => $deposit->posted_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function mapStoreFunding(TreasuryFunding $funding): array
    {
        return [
            'id' => $funding->id,
            'reference' => $funding->reference,
            'amount' => $this->money($this->cents($funding->amount)),
            'destination_store' => $funding->destinationStore ? $this->mapCashSite($funding->destinationStore) : null,
            'management_expected_balance' => $this->money($this->cents($funding->management_expected_balance)),
            'store_expected_balance' => $this->money($this->cents($funding->store_expected_balance)),
            'management_balance_before' => $this->money($this->cents($funding->management_balance_before)),
            'management_balance_after' => $this->money($this->cents($funding->management_balance_after)),
            'store_balance_before' => $this->money($this->cents($funding->store_balance_before)),
            'store_balance_after' => $this->money($this->cents($funding->store_balance_after)),
            'funded_by' => ApiPresenter::fullName($funding->fundedBy?->first_name, $funding->fundedBy?->last_name),
            'note' => $funding->note,
            'posted_at' => $funding->posted_at?->toIso8601String(),
        ];
    }

    /** @return array{by_category: array<string, string>, total: string} */
    private function managementSpendingSummary(int $managementTreasuryId): array
    {
        $byCategory = [];
        $totalCents = 0;
        foreach (['salaries', 'owner_draw', 'general_admin', 'other'] as $category) {
            $amountCents = $this->sumColumn(
                ManagementTreasurySpending::query()
                    ->where('management_treasury_id', $managementTreasuryId)
                    ->where('category', $category),
                'amount',
            );
            $byCategory[$category] = $this->money($amountCents);
            $totalCents += $amountCents;
        }

        return ['by_category' => $byCategory, 'total' => $this->money($totalCents)];
    }

    /** @return array<int, array<string, mixed>> */
    private function managementLedger(int $managementTreasuryId): array
    {
        $withdrawals = TreasuryWithdrawal::query()->with(['sourceStore:id,name,kind,system_key', 'withdrawnBy:id,first_name,last_name'])
            ->where('management_treasury_id', $managementTreasuryId)
            ->orderByDesc('posted_at')->orderByDesc('id')->limit(100)->get()
            ->map(fn (TreasuryWithdrawal $withdrawal): array => [
                'id' => $withdrawal->id,
                'type' => 'treasury_withdrawal',
                'source_type' => 'treasury_withdrawal',
                'reference' => $withdrawal->reference,
                'amount' => $this->money($this->cents($withdrawal->amount)),
                'signed_amount' => $this->money($this->cents($withdrawal->amount)),
                'direction' => 'incoming',
                'balance_after' => $this->money($this->cents($withdrawal->management_balance_after)),
                'store' => $withdrawal->sourceStore ? $this->mapCashSite($withdrawal->sourceStore) : null,
                'recorded_by' => ApiPresenter::fullName($withdrawal->withdrawnBy?->first_name, $withdrawal->withdrawnBy?->last_name),
                'note' => $withdrawal->note,
                'posted_at' => $withdrawal->posted_at?->toIso8601String(),
            ]);
        $spendings = ManagementTreasurySpending::query()->with('spentBy:id,first_name,last_name')
            ->where('management_treasury_id', $managementTreasuryId)
            ->orderByDesc('posted_at')->orderByDesc('id')->limit(100)->get()
            ->map(fn (ManagementTreasurySpending $spending): array => [
                'id' => $spending->id,
                'type' => 'management_treasury_spending',
                'source_type' => 'management_treasury_spending',
                'reference' => $spending->reference,
                'category' => $spending->category,
                'amount' => $this->money($this->cents($spending->amount)),
                'signed_amount' => '-'.$this->money($this->cents($spending->amount)),
                'direction' => 'outgoing',
                'balance_after' => $this->money($this->cents($spending->management_balance_after)),
                'store' => null,
                'recorded_by' => ApiPresenter::fullName($spending->spentBy?->first_name, $spending->spentBy?->last_name),
                'note' => $spending->note,
                'posted_at' => $spending->posted_at?->toIso8601String(),
            ]);
        $deposits = ManagementTreasuryDeposit::query()->with('depositedBy:id,first_name,last_name')
            ->where('management_treasury_id', $managementTreasuryId)
            ->orderByDesc('posted_at')->orderByDesc('id')->limit(100)->get()
            ->map(fn (ManagementTreasuryDeposit $deposit): array => [
                'id' => $deposit->id,
                'type' => 'management_treasury_deposit',
                'source_type' => 'management_treasury_deposit',
                'reference' => $deposit->reference,
                'amount' => $this->money($this->cents($deposit->amount)),
                'signed_amount' => $this->money($this->cents($deposit->amount)),
                'direction' => 'incoming',
                'balance_after' => $this->money($this->cents($deposit->management_balance_after)),
                'store' => null,
                'recorded_by' => ApiPresenter::fullName($deposit->depositedBy?->first_name, $deposit->depositedBy?->last_name),
                'note' => $deposit->note,
                'posted_at' => $deposit->posted_at?->toIso8601String(),
            ]);
        $fundings = TreasuryFunding::query()->with(['destinationStore:id,name,kind,system_key', 'fundedBy:id,first_name,last_name'])
            ->where('management_treasury_id', $managementTreasuryId)
            ->orderByDesc('posted_at')->orderByDesc('id')->limit(100)->get()
            ->map(fn (TreasuryFunding $funding): array => [
                'id' => $funding->id,
                'type' => 'site_cash_funding',
                'source_type' => 'site_cash_funding',
                'reference' => $funding->reference,
                'amount' => $this->money($this->cents($funding->amount)),
                'signed_amount' => '-'.$this->money($this->cents($funding->amount)),
                'direction' => 'outgoing',
                'balance_after' => $this->money($this->cents($funding->management_balance_after)),
                'store' => $funding->destinationStore ? $this->mapCashSite($funding->destinationStore) : null,
                'recorded_by' => ApiPresenter::fullName($funding->fundedBy?->first_name, $funding->fundedBy?->last_name),
                'note' => $funding->note,
                'posted_at' => $funding->posted_at?->toIso8601String(),
            ]);

        $reversalSourceIds = $withdrawals->map(fn (array $movement): array => ['treasury_withdrawal', $movement['id']])
            ->concat($spendings->map(fn (array $movement): array => ['management_treasury_spending', $movement['id']]))
            ->concat($deposits->map(fn (array $movement): array => ['management_treasury_deposit', $movement['id']]))
            ->concat($fundings->map(fn (array $movement): array => ['site_cash_funding', $movement['id']]));
        $reversalRows = $reversalSourceIds->isEmpty() ? collect() : TreasuryMovementReversal::query()
            ->whereIn('original_source_type', $reversalSourceIds->pluck(0)->unique()->all())
            ->whereIn('original_source_id', $reversalSourceIds->pluck(1)->unique()->all())
            ->get()->keyBy(fn (TreasuryMovementReversal $reversal): string => $reversal->original_source_type.':'.$reversal->original_source_id);
        $managementLegs = TreasuryMovement::query()->where('management_treasury_id', $managementTreasuryId)
            ->whereIn('source_type', ['treasury_withdrawal', 'management_treasury_spending', 'management_treasury_deposit', 'site_cash_funding'])
            ->get(['id', 'source_type', 'source_id'])
            ->keyBy(fn (TreasuryMovement $movement): string => $movement->source_type.':'.$movement->source_id);
        $withReversalLink = fn (array $movement): array => [
            ...$movement,
            'movement_id' => $managementLegs->get($movement['source_type'].':'.$movement['id'])?->id,
            'reversed_by' => $reversalRows->get($movement['source_type'].':'.$movement['id'])?->reference,
        ];
        $reversals = TreasuryMovementReversal::query()->with(['store:id,name,kind,system_key', 'reversedBy:id,first_name,last_name'])
            ->where('management_treasury_id', $managementTreasuryId)
            ->orderByDesc('posted_at')->orderByDesc('id')->limit(100)->get()
            ->map(fn (TreasuryMovementReversal $reversal): array => [
                'id' => $reversal->id,
                'type' => 'movement_reversal',
                'source_type' => 'treasury_movement_reversal',
                'reference' => $reversal->reference,
                'movement_id' => null,
                'reversed_by' => null,
                'original_reference' => $reversal->original_reference,
                'amount' => $this->money(abs($this->cents($reversal->management_signed_amount))),
                'signed_amount' => $this->money($this->cents($reversal->management_signed_amount)),
                'direction' => $this->cents($reversal->management_signed_amount) >= 0 ? 'incoming' : 'outgoing',
                'balance_after' => $this->money($this->cents($reversal->management_balance_after)),
                'store' => $reversal->store ? $this->mapCashSite($reversal->store) : null,
                'recorded_by' => ApiPresenter::fullName($reversal->reversedBy?->first_name, $reversal->reversedBy?->last_name),
                'note' => 'عكس '.$reversal->original_reference.': '.$reversal->reason,
                'posted_at' => $reversal->posted_at?->toIso8601String(),
            ]);

        $order = fn (array $movement): string => ($movement['posted_at'] ?? '').'|'.$movement['type'].'|'.$movement['id'];

        return $withdrawals->concat($spendings)->concat($deposits)->concat($fundings)->map($withReversalLink)->concat($reversals)
            ->sortByDesc($order)
            ->take(100)
            ->sortBy($order)
            ->values()
            ->all();
    }

    private function lockManagementTreasury(): ManagementTreasury
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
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

    /** @return array<string, mixed> */
    private function mapWithdrawal(TreasuryWithdrawal $withdrawal): array
    {
        return [
            'id' => $withdrawal->id,
            'reference' => $withdrawal->reference,
            'mode' => $withdrawal->mode,
            'amount' => $this->money($this->cents($withdrawal->amount)),
            'source_store' => $withdrawal->sourceStore ? $this->mapCashSite($withdrawal->sourceStore) : null,
            'management_treasury' => $withdrawal->managementTreasury ? [
                'id' => $withdrawal->management_treasury_id,
                'name' => $withdrawal->managementTreasury->name,
            ] : null,
            'source_balance_before' => $this->money($this->cents($withdrawal->source_balance_before)),
            'source_balance_after' => $this->money($this->cents($withdrawal->source_balance_after)),
            'management_balance_before' => $this->money($this->cents($withdrawal->management_balance_before)),
            'management_balance_after' => $this->money($this->cents($withdrawal->management_balance_after)),
            'withdrawn_by' => ApiPresenter::fullName($withdrawal->withdrawnBy?->first_name, $withdrawal->withdrawnBy?->last_name),
            'note' => $withdrawal->note,
            'posted_at' => $withdrawal->posted_at?->toIso8601String(),
            'count' => $withdrawal->cashCount ? $this->mapCount($withdrawal->cashCount) : null,
        ];
    }

    private function ensureAdmin(User $actor): void
    {
        if ($actor->type !== 'admin') {
            throw new HttpException(403, 'Only the store administrator can withdraw site cash.');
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

    /** @return array<string, mixed> */
    private function mapCashSite(Store $store): array
    {
        return [
            'id' => $store->id,
            'name' => $store->name,
            'kind' => $store->system_key === 'online-store' ? 'online' : 'physical',
            'cash_type' => $store->system_key === 'online-store' ? 'cod' : 'cash',
        ];
    }

    private function balanceCentsForStore(int $storeId): int
    {
        return $this->movementCents(TreasuryMovement::query()->where('store_id', $storeId));
    }

    private function managementBalanceCents(int $managementTreasuryId): int
    {
        return $this->movementCents(TreasuryMovement::query()->where('management_treasury_id', $managementTreasuryId));
    }

    /** @param array<string, mixed> $store */
    private function notifySiteWithdrawal(Store $store, User $actor, TreasuryWithdrawal $withdrawal, int $amountCents, int $remainingCents): void
    {
        $online = $store->system_key === 'online-store';
        $actorName = ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: 'مدير المتاجر';
        $description = sprintf(
            'سجّل %s سحب %s من %s إلى خزينة الإدارة. الرصيد الدفتري المتبقي %s. المرجع %s.%s',
            $actorName,
            $this->money($amountCents),
            $store->name,
            $this->money($remainingCents),
            $withdrawal->reference,
            $withdrawal->note ? ' '.$withdrawal->note : '',
        );
        SystemNotification::query()->create([
            'audience' => $online ? 'online-manager' : 'store-manager',
            'store_id' => $online ? null : $store->id,
            'type' => 'financial',
            'title' => 'سحب إلى خزينة الإدارة',
            'description' => $description,
            'link' => '/store/?page=financial-reports&tab=treasury&date='.$withdrawal->posted_at->toDateString(),
            'is_read' => false,
        ]);
    }

    private function notifySiteFunding(Store $store, User $actor, TreasuryFunding $funding, int $amountCents, int $remainingCents): void
    {
        $online = $store->system_key === 'online-store';
        $actorName = ApiPresenter::fullName($actor->first_name, $actor->last_name) ?: 'مدير المتاجر';
        $description = sprintf(
            'سجّل %s تحويل عهدة %s إلى %s من خزينة الإدارة. الرصيد الدفتري المتبقي %s. المرجع %s.%s',
            $actorName,
            $this->money($amountCents),
            $store->name,
            $this->money($remainingCents),
            $funding->reference,
            $funding->note ? ' '.$funding->note : '',
        );
        SystemNotification::query()->create([
            'audience' => $online ? 'online-manager' : 'store-manager',
            'store_id' => $online ? null : $store->id,
            'type' => 'financial',
            'title' => 'تحويل عهدة من خزينة الإدارة',
            'description' => $description,
            'link' => '/store/?page=financial-reports&tab=treasury&date='.$funding->posted_at->toDateString(),
            'is_read' => false,
        ]);
    }

    /** @return array<int, array<string, mixed>> */
    private function siteManagementMovements(Store $store, CarbonImmutable $start, string $asOfSql): array
    {
        $withdrawals = TreasuryWithdrawal::query()->with('withdrawnBy:id,first_name,last_name')
            ->where('source_store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->get()
            ->map(fn (TreasuryWithdrawal $withdrawal): array => [
                'id' => 'treasury_withdrawal-'.$withdrawal->id,
                'type' => 'treasury_withdrawal',
                'reference' => $withdrawal->reference,
                'movement_id' => $this->storeLegId('treasury_withdrawal', $withdrawal->id, $store->id),
                'reversed_by' => $this->reversalReference('treasury_withdrawal', $withdrawal->id),
                'signed_amount' => '-'.$this->money($this->cents($withdrawal->amount)),
                'direction' => 'outgoing',
                'amount' => $this->money($this->cents($withdrawal->amount)),
                'posted_at' => $withdrawal->posted_at?->toIso8601String(),
                'recorded_by' => ApiPresenter::fullName($withdrawal->withdrawnBy?->first_name, $withdrawal->withdrawnBy?->last_name),
                'note' => $withdrawal->note,
            ]);
        $fundings = TreasuryFunding::query()->with('fundedBy:id,first_name,last_name')
            ->where('destination_store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->get()
            ->map(fn (TreasuryFunding $funding): array => [
                'id' => 'site_cash_funding-'.$funding->id,
                'type' => 'site_cash_funding',
                'reference' => $funding->reference,
                'movement_id' => $this->storeLegId('site_cash_funding', $funding->id, $store->id),
                'reversed_by' => $this->reversalReference('site_cash_funding', $funding->id),
                'signed_amount' => $this->money($this->cents($funding->amount)),
                'direction' => 'incoming',
                'amount' => $this->money($this->cents($funding->amount)),
                'posted_at' => $funding->posted_at?->toIso8601String(),
                'recorded_by' => ApiPresenter::fullName($funding->fundedBy?->first_name, $funding->fundedBy?->last_name),
                'note' => $funding->note,
            ]);
        $varianceAdjustments = TreasuryVarianceAdjustment::query()->with('adjustedBy:id,first_name,last_name')
            ->where('store_id', $store->id)
            ->where('posted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('posted_at', '<=', $asOfSql)
            ->get()
            ->map(fn (TreasuryVarianceAdjustment $adjustment): array => [
                'id' => 'treasury_variance_adjustment-'.$adjustment->id,
                'type' => 'treasury_variance_adjustment',
                'reference' => $adjustment->reference,
                'movement_id' => $this->storeLegId('treasury_variance_adjustment', $adjustment->id, $store->id),
                'reversed_by' => $this->reversalReference('treasury_variance_adjustment', $adjustment->id),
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
                'note' => 'عكس '.$reversal->original_reference.': '.$reversal->reason,
            ]);

        return $withdrawals->concat($fundings)->concat($varianceAdjustments)->concat($reversals)
            ->sortBy(fn (array $movement): string => $movement['posted_at'].'-'.$movement['reference'])
            ->values()
            ->all();
    }

    /**
     * The book balance a count reconciles with: its calculated snapshot, or, once an active
     * (unreversed) variance adjustment closed its difference, the counted cash itself.
     */
    private function countSnapshotCents(TreasuryCashCount $count): int
    {
        return $this->activeVarianceAdjustment($count->id)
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
        return match ($type) {
            'treasury_withdrawal' => TreasuryWithdrawal::query()->whereKey($sourceId)->value('reference'),
            'site_cash_funding' => TreasuryFunding::query()->whereKey($sourceId)->value('reference'),
            'treasury_variance_adjustment' => TreasuryVarianceAdjustment::query()->whereKey($sourceId)->value('reference'),
            'treasury_movement_reversal' => TreasuryMovementReversal::query()->whereKey($sourceId)->value('reference'),
            default => null,
        };
    }

    private function storeLegId(string $sourceType, int $sourceId, int $storeId): ?int
    {
        return TreasuryMovement::query()->where('source_type', $sourceType)
            ->where('source_id', $sourceId)->where('store_id', $storeId)->value('id');
    }

    private function reversalReference(string $sourceType, int $sourceId): ?string
    {
        return TreasuryMovementReversal::query()
            ->where('original_source_type', $sourceType)
            ->where('original_source_id', $sourceId)->value('reference');
    }

    /** @return array<string, mixed> */
    public function adminCounts(?string $from, ?string $to, ?int $storeId): array
    {
        $this->assertDateRange($from, $to);
        $query = TreasuryCashCount::query()->with(['store:id,name', 'countedBy:id,first_name,last_name']);
        if ($from !== null) {
            $query->where('counted_at', '>=', $this->start($from)->format('Y-m-d H:i:s'));
        }
        if ($to !== null) {
            $query->where('counted_at', '<', $this->start($to)->addDay()->format('Y-m-d H:i:s'));
        }
        if ($storeId !== null) {
            $query->where('store_id', $storeId);
        }

        return ['counts' => $query->orderByDesc('counted_at')->limit(200)->get()->map(fn (TreasuryCashCount $count): array => $this->mapCount($count))->all()];
    }

    /** @return array<string, mixed> */
    public function adminCount(int $countId): array
    {
        $count = TreasuryCashCount::query()->with(['store:id,name', 'countedBy:id,first_name,last_name'])->findOrFail($countId);

        return ['count' => $this->mapCount($count)];
    }

    /** @return array<string, mixed> */
    private function dailyTreasury(Store $store, string $date): array
    {
        $start = $this->start($date);
        $endExclusive = $start->addDay();
        $today = CarbonImmutable::now($this->timezone)->toDateString();
        $asOf = $date === $today ? CarbonImmutable::now($this->timezone)->startOfSecond() : $endExclusive->subSecond();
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
        $counts = TreasuryCashCount::query()->with('countedBy:id,first_name,last_name')
            ->where('store_id', $store->id)
            ->where('counted_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('counted_at', '<=', $asOfSql)
            ->orderBy('counted_at')->orderBy('id')->get();
        $latestCountModel = $this->latestCountThrough($store, $asOfSql);

        return [
            'store' => ['id' => $store->id, 'name' => $store->name],
            'date' => $date,
            'timezone' => $this->timezone,
            'as_of' => $asOf->toIso8601String(),
            'opening_balance' => $this->money($opening),
            'incoming_amount' => $this->money($incoming),
            'outgoing_amount' => $this->money($outgoing),
            'calculated_balance' => $this->money($balance),
            'movements' => $movements->map(fn (TreasuryMovement $movement): array => $this->mapMovement($movement))->all(),
            'management_movements' => $this->siteManagementMovements($store, $start, $asOfSql),
            'counts' => $counts->map(fn (TreasuryCashCount $count): array => $this->mapCount($count))->all(),
            'latest_count' => $latestCountModel ? $this->mapCount($latestCountModel) : null,
        ];
    }

    /**
     * Exact integer-cent 3-section daily treasury reconciliation for the Design B workbench.
     * Reuses the same local-day half-open boundary and signed-ledger authority as dailyTreasury().
     *
     * @return array<string, mixed>
     */
    public function workbenchSiteTreasury(Store $store, CarbonImmutable $asOf): array
    {
        $localAsOf = $asOf->setTimezone($this->timezone)->startOfSecond();
        $date = $localAsOf->toDateString();
        $start = $this->start($date);
        $asOfSql = $localAsOf->format('Y-m-d H:i:s');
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
        $latestCount = $latestCountModel ? $this->mapCount($latestCountModel) : null;
        $cashCountStatus = $this->buildCashCountStatus($latestCountModel, $balance);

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
            ? BranchSettlement::query()->with('branchStore:id,name')->whereIn('id', $settlementIds)->get()->keyBy('id')
            : collect();

        $managementMovements = array_map(fn (array $movement): array => $movement + [
            'time' => $movement['posted_at'] ? CarbonImmutable::parse($movement['posted_at'])->setTimezone($this->timezone)->format('H:i') : '',
        ], $this->siteManagementMovements($store, $start, $asOfSql));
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
                        'time' => $movement->posted_at?->setTimezone($this->timezone)->format('H:i') ?? '',
                        'posted_at' => $movement->posted_at?->toIso8601String(),
                        'amount' => $this->money($debit),
                    ];
                } elseif ($signed >= 0) {
                    $recordedCashInflows += $signed;
                } elseif ($type === 'customer_return_refund') {
                    $directShippingRefunds += -$signed;
                } elseif (in_array($type, ['store_expense', 'vendor_invoice_payment'], true)) {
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
                } elseif (in_array($type, ['store_expense', 'vendor_invoice_payment'], true)) {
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

        return [
            'treasury' => $treasury,
            'latest_count' => $latestCount,
            'cash_count_status' => $cashCountStatus,
            'movements' => $movements->map(fn (TreasuryMovement $movement): array => $this->mapWorkbenchMovement($movement, $settlementMap, $managementReferences))->all(),
        ];
    }

    private function latestCountThrough(Store $store, string $asOfSql): ?TreasuryCashCount
    {
        return $this->latestCountQuery($store->id, $asOfSql)
            ->with(['store:id,name', 'countedBy:id,first_name,last_name'])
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
    private function buildCashCountStatus(?TreasuryCashCount $latestCount, int $currentCalculatedCents): array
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
        $calculatedAtCountCents = $this->countSnapshotCents($latestCount) - $linkedWithdrawalCents;
        $currentDiffCents = $countedCents - $currentCalculatedCents;
        $balanceChanged = $currentCalculatedCents !== $calculatedAtCountCents;

        if ($balanceChanged) {
            return [
                'state' => 'stale',
                'counted_balance' => $this->money($countedCents),
                'current_diff' => $this->money($currentDiffCents),
                'balance_changed_since_count' => true,
                'has_alert' => true,
            ];
        }

        if ($currentDiffCents === 0) {
            return [
                'state' => 'matched',
                'counted_balance' => $this->money($countedCents),
                'current_diff' => '0.00',
                'balance_changed_since_count' => false,
                'has_alert' => false,
            ];
        }

        return [
            'state' => 'mismatch',
            'counted_balance' => $this->money($countedCents),
            'current_diff' => $this->money($currentDiffCents),
            'balance_changed_since_count' => false,
            'has_alert' => true,
        ];
    }

    /**
     * @param  Collection<int, BranchSettlement>  $settlementMap
     * @return array<string, mixed>
     */
    private function mapWorkbenchMovement(TreasuryMovement $movement, $settlementMap, array $managementReferences = []): array
    {
        $base = $this->mapMovement($movement);
        $time = $movement->posted_at?->setTimezone($this->timezone)->format('H:i') ?? '';
        $type = (string) $movement->movement_type;
        $settlement = $type === 'branch_settlement_sent' ? $settlementMap->get($movement->source_id) : null;

        $ref = match ($type) {
            'pos_sale' => 'POS-'.$movement->source_id,
            'store_expense' => 'EXP-'.$movement->source_id,
            'vendor_invoice_payment' => 'VND-'.$movement->source_id,
            'customer_return_refund' => 'RET-'.$movement->source_id,
            'branch_settlement_sent' => $settlement ? $settlement->reference() : 'BS-'.str_pad((string) $movement->source_id, 4, '0', STR_PAD_LEFT),
            'branch_settlement_receipt' => 'BS-'.str_pad((string) $movement->source_id, 4, '0', STR_PAD_LEFT),
            'treasury_withdrawal', 'site_cash_funding', 'treasury_variance_adjustment', 'treasury_movement_reversal' => $managementReferences[$type.'-'.$movement->source_id] ?? $this->managementReference($type, (int) $movement->source_id),
            default => strtoupper($type).'-'.$movement->source_id,
        } ?? strtoupper($type).'-'.$movement->source_id;

        [$descAr, $descEn] = match ($type) {
            'pos_sale' => ['فاتورة بيع حضوري مؤكدة', 'Confirmed in-store POS invoice'],
            'store_expense' => ['مصروف تشغيلي للمتجر', 'Store operating expense'],
            'vendor_invoice_payment' => ['دفعة فاتورة مورّد', 'Vendor invoice payment'],
            'customer_return_refund' => ['دفع مرتجع طلب أونلاين', 'Online order return refund'],
            'branch_settlement_sent' => [
                $settlement?->branchStore?->name
                    ? 'تسديد لـ'.$settlement->branchStore->name.' ('.$ref.')'
                    : 'دفعة تسديد مرسلة لفرع ('.$ref.')',
                $settlement?->branchStore?->name
                    ? 'Settlement paid to '.$settlement->branchStore->name.' ('.$ref.')'
                    : 'Settlement dispatched to branch ('.$ref.')',
            ],
            'branch_settlement_receipt' => ['استلام دفعة تسديد من المتجر الإلكتروني', 'Settlement payment received from Online Store'],
            'opening_cash' => ['رصيد نقدي افتتاحي مسجّل', 'Recorded opening cash entry'],
            'treasury_withdrawal' => ['سحب إلى خزينة الإدارة', 'Transfer to management treasury'],
            'site_cash_funding' => ['تمويل من خزينة الإدارة', 'Funding from management treasury'],
            'treasury_variance_adjustment' => ['تسوية فرق جرد', 'Treasury Variance Adjustment'],
            'treasury_movement_reversal' => ['عكس حركة', 'Movement Reversal'],
            default => ['حركة خزينة نقدية ('.$type.')', 'Cash treasury movement ('.$type.')'],
        };

        return [
            ...$base,
            'time' => $time,
            'reference' => $ref,
            'description_ar' => $descAr,
            'description_en' => $descEn,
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
            'branchStore:id,name', 'onlineStore:id,name',
            'events.recordedBy:id,first_name,last_name',
            'events.actualRecipient:id,first_name,last_name',
            'events.receivedAtStore:id,name',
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
        })->map(fn (BranchSettlement $settlement): array => $this->mapSettlement($settlement, $asOf))->values()->all();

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
                'store' => ['id' => $branch->id, 'name' => $branch->name],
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
    private function expenses(?Store $selectedStore, User $actor, CarbonImmutable $start, CarbonImmutable $endExclusive): array
    {
        $storeId = $actor->type === 'store-manager' ? $selectedStore?->id : ($selectedStore?->kind === 'physical' ? $selectedStore->id : null);
        $expenseQuery = StoreExpense::query()->with('store:id,name')
            ->where('paid_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('paid_at', '<', $endExclusive->format('Y-m-d H:i:s'));
        $paymentQuery = VendorInvoicePayment::query()->with('invoice.store:id,name')
            ->whereHas('invoice', function (Builder $query) use ($storeId): void {
                if ($storeId !== null) {
                    $query->where('store_id', $storeId);
                } else {
                    $query->whereHas('store', fn (Builder $storeQuery) => $storeQuery->where('kind', 'physical'));
                }
            })
            ->where('paid_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('paid_at', '<', $endExclusive->format('Y-m-d H:i:s'));
        if ($storeId !== null) {
            $expenseQuery->where('store_id', $storeId);
        } elseif ($selectedStore?->system_key === 'online-store') {
            $expenseQuery->whereRaw('1 = 0');
        } elseif ($actor->type !== 'admin' || $selectedStore === null) {
            $expenseQuery->whereHas('store', fn (Builder $query) => $query->where('kind', 'physical'));
        }
        if ($selectedStore?->system_key === 'online-store') {
            $paymentQuery->whereRaw('1 = 0');
        }
        $expenses = $expenseQuery->orderBy('paid_at')->get();
        $payments = $paymentQuery->orderBy('paid_at')->get();

        return [
            'expense_total' => $this->money($expenses->sum(fn (StoreExpense $expense): int => $this->cents($expense->amount))),
            'vendor_payment_total' => $this->money($payments->sum(fn (VendorInvoicePayment $payment): int => $this->cents($payment->amount))),
            'items' => $expenses->map(fn (StoreExpense $expense): array => [
                'kind' => 'expense', 'id' => $expense->id, 'description' => $expense->description,
                'amount' => $this->money($this->cents($expense->amount)), 'paid_at' => $expense->paid_at?->toIso8601String(),
                'store' => ['id' => $expense->store_id, 'name' => $expense->store?->name],
            ])->concat($payments->map(fn (VendorInvoicePayment $payment): array => [
                'kind' => 'vendor_payment', 'id' => $payment->id, 'description' => $payment->invoice?->vendor?->name ?? 'Vendor payment',
                'amount' => $this->money($this->cents($payment->amount)), 'paid_at' => $payment->paid_at?->toIso8601String(),
                'store' => ['id' => $payment->invoice?->store_id, 'name' => $payment->invoice?->store?->name],
            ]))->sortBy('paid_at')->values()->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function mapMovement(TreasuryMovement $movement): array
    {
        $signedCents = $this->cents($movement->signed_amount);
        $reference = null;
        $originalReference = null;
        $reason = null;
        $reversedBy = null;
        if ($movement->source_type === 'treasury_movement_reversal') {
            $reversal = TreasuryMovementReversal::query()->find($movement->source_id);
            $reference = $reversal?->reference;
            $originalReference = $reversal?->original_reference;
            $reason = $reversal?->reason;
        } else {
            $reversedBy = TreasuryMovementReversal::query()
                ->where('original_source_type', $movement->source_type)
                ->where('original_source_id', $movement->source_id)->value('reference');
        }

        return [
            'id' => $movement->id,
            'type' => $movement->movement_type,
            'source_type' => $movement->source_type,
            'source_id' => $movement->source_id,
            'reference' => $reference,
            'original_reference' => $originalReference,
            'reversed_by' => $reversedBy,
            'reason' => $reason,
            'signed_amount' => $this->money($signedCents),
            'direction' => $signedCents >= 0 ? 'incoming' : 'outgoing',
            'amount' => $this->money(abs($signedCents)),
            'posted_at' => $movement->posted_at?->toIso8601String(),
            'recorded_by' => ApiPresenter::fullName($movement->recordedBy?->first_name, $movement->recordedBy?->last_name),
        ];
    }

    /** @return array<string, mixed> */
    private function mapCount(TreasuryCashCount $count): array
    {
        return [
            'id' => $count->id,
            'store' => ['id' => $count->store_id, 'name' => $count->store?->name],
            'actual_amount' => $this->money($this->cents($count->actual_amount)),
            'calculated_amount' => $this->money($this->cents($count->calculated_amount)),
            'variance_amount' => $this->money($this->cents($count->variance_amount)),
            'counted_at' => $count->counted_at?->toIso8601String(),
            'counted_by' => ApiPresenter::fullName($count->countedBy?->first_name, $count->countedBy?->last_name),
        ];
    }

    /** @return array<string, mixed> */
    private function mapSettlement(BranchSettlement $settlement, CarbonImmutable $asOf): array
    {
        $events = $settlement->events->filter(fn (BranchSettlementEvent $event): bool => $event->created_at <= $asOf);
        $received = $events->where('event_type', 'receipt')->sum(fn (BranchSettlementEvent $event): int => $this->cents($event->amount));
        $released = $events->where('event_type', 'shortfall_release')->sum(fn (BranchSettlementEvent $event): int => $this->cents($event->amount));
        $outstanding = max(0, $this->cents($settlement->sent_amount) - $received - $released);

        return [
            'id' => $settlement->id,
            'reference' => $settlement->reference(),
            'branch' => ['id' => $settlement->branch_store_id, 'name' => $settlement->branchStore?->name],
            'online_store' => ['id' => $settlement->online_store_id, 'name' => $settlement->onlineStore?->name],
            'sent_amount' => $this->money($this->cents($settlement->sent_amount)),
            'received_amount' => $this->money($received),
            'released_amount' => $this->money($released),
            'outstanding_amount' => $this->money($outstanding),
            'status' => $outstanding === 0 ? ($released > 0 ? 'resolved' : 'received') : ($events->contains('event_type', 'receipt') ? 'under_review' : 'in_transit'),
            'sent_at' => $settlement->sent_at?->toIso8601String(),
            'events' => $events->map(fn (BranchSettlementEvent $event): array => [
                'id' => $event->id,
                'type' => $event->event_type,
                'amount' => $this->money($this->cents($event->amount)),
                'recorded_by' => ApiPresenter::fullName($event->recordedBy?->first_name, $event->recordedBy?->last_name),
                'actual_recipient' => ApiPresenter::fullName($event->actualRecipient?->first_name, $event->actualRecipient?->last_name),
                'received_at_store' => $event->receivedAtStore ? ['id' => $event->receivedAtStore->id, 'name' => $event->receivedAtStore->name] : null,
                'reason' => $event->reason,
                'at' => $event->created_at?->toIso8601String(),
            ])->all(),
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
            $this->start($from);
        }
        if ($to !== null) {
            $this->start($to);
        }
        if ($from !== null && $to !== null && $from > $to) {
            throw new HttpException(422, 'The report start date must be on or before the end date.');
        }
    }

    private function start(string $date): CarbonImmutable
    {
        $parsed = CarbonImmutable::createFromFormat('!Y-m-d', $date, $this->timezone);
        if (! $parsed || $parsed->format('Y-m-d') !== $date) {
            throw new HttpException(422, 'A valid local date is required.');
        }

        return $parsed;
    }

    private function movementCents(Builder $query): int
    {
        return $query->get(['signed_amount'])->sum(fn (TreasuryMovement $movement): int => $this->cents($movement->signed_amount));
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

        if (DB::connection()->getDriverName() === 'sqlite') {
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
        $value = trim((string) ($amount ?? '0'));
        if (! preg_match('/^(-?)(\d+)(?:\.(\d{1,2}))?$/', $value, $matches)) {
            throw new \InvalidArgumentException('Invalid decimal money value.');
        }
        $cents = ((int) $matches[2] * 100) + (int) str_pad($matches[3] ?? '', 2, '0');

        return ($matches[1] ?? '') === '-' ? -$cents : $cents;
    }

    private function money(int $cents): string
    {
        $sign = $cents < 0 ? '-' : '';
        $absolute = abs($cents);

        return $sign.intdiv($absolute, 100).'.'.str_pad((string) ($absolute % 100), 2, '0', STR_PAD_LEFT);
    }
}

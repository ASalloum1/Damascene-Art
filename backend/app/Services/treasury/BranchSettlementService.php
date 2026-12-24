<?php

namespace App\Services\treasury;

use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Models\Store;
use App\Models\SystemNotification;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Support\ApiPresenter;
use App\Support\StaffNotificationKind;
use App\Support\StaffText;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class BranchSettlementService
{
    /** @return array<string, mixed> */
    public function onlineIndex(User $actor): array
    {
        $onlineStore = $this->onlineStoreFor($actor);
        $branches = Store::query()
            ->where('kind', 'physical')
            ->orderBy('name')
            ->get();
        $branches = $branches->filter(fn (Store $branch): bool => ApiPresenter::normalizeStoreStatus($branch->status) === 'active')->values();

        return [
            'branches' => $branches->map(fn (Store $branch): array => array_merge(
                $this->mapStore($branch),
                $this->balanceSummary($branch->id),
            ))->all(),
            'settlements' => $this->settlementQuery()->where('online_store_id', $onlineStore->id)
                ->latest('id')
                ->get()
                ->map(fn (BranchSettlement $settlement): array => $this->mapSettlement($settlement))
                ->all(),
        ];
    }

    /** @return array<string, mixed> */
    public function branchIndex(User $actor): array
    {
        $branch = $this->branchStoreFor($actor);

        return [
            'branch' => $this->mapStore($branch),
            'summary' => $this->balanceSummary($branch->id),
            'settlements' => $this->settlementQuery()->where('branch_store_id', $branch->id)
                ->latest('id')
                ->get()
                ->map(fn (BranchSettlement $settlement): array => $this->mapSettlement($settlement))
                ->all(),
        ];
    }

    /** @return array<string, mixed> */
    public function adminIndex(User $actor): array
    {
        $this->ensureAdmin($actor);
        $branches = Store::query()->where('kind', 'physical')->orderBy('name')->get();

        return [
            'branches' => $branches->map(fn (Store $branch): array => array_merge(
                $this->mapStore($branch),
                $this->balanceSummary($branch->id),
            ))->all(),
            'settlements' => $this->settlementQuery()->latest('id')->get()
                ->map(fn (BranchSettlement $settlement): array => $this->mapSettlement($settlement))
                ->all(),
        ];
    }

    /**
     * @param  array{branch_store_id: int|string, amount: int|float|string, idempotency_key: string}  $data
     * @return array{settlement: array<string, mixed>, replayed: bool}
     */
    public function send(User $actor, array $data): array
    {
        $onlineStore = $this->onlineStoreFor($actor);
        $branch = Store::query()->whereKey((int) $data['branch_store_id'])->first();
        if (! $branch || $branch->kind !== 'physical' || ApiPresenter::normalizeStoreStatus($branch->status) !== 'active') {
            throw new HttpException(404, 'The active physical branch was not found.');
        }

        $amountCents = $this->positiveAmountCents($data['amount'], 'amount');
        $idempotencyKey = trim($data['idempotency_key']);
        $fingerprint = $this->fingerprint([
            'branch_store_id' => $branch->id,
            'amount' => $this->money($amountCents),
            'sent_by_user_id' => $actor->id,
        ]);

        try {
            return DB::transaction(function () use ($actor, $onlineStore, $branch, $amountCents, $idempotencyKey, $fingerprint): array {
                $lockedStores = $this->lockStoresInOrder([$onlineStore->id, $branch->id]);
                $lockedOnlineStore = $lockedStores->get($onlineStore->id);
                $lockedBranch = $lockedStores->get($branch->id);
                if (! $lockedOnlineStore || ! $lockedBranch || $lockedBranch->kind !== 'physical' || ApiPresenter::normalizeStoreStatus($lockedBranch->status) !== 'active') {
                    throw new HttpException(404, 'The active physical branch was not found.');
                }

                $existing = BranchSettlement::query()
                    ->where('online_store_id', $lockedOnlineStore->id)
                    ->where('idempotency_key', $idempotencyKey)
                    ->lockForUpdate()
                    ->first();
                if ($existing) {
                    $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

                    return [
                        'settlement' => $this->mapSettlement($this->loadSettlement($existing->id)),
                        'replayed' => true,
                    ];
                }

                $summary = $this->balanceSummary($lockedBranch->id);
                if ($amountCents > $this->toCents($summary['available_amount'])) {
                    throw ValidationException::withMessages([
                        'amount' => 'The send amount exceeds the branch receivable available for settlement.',
                    ]);
                }

                $sentAt = now();
                $settlement = BranchSettlement::query()->create([
                    'online_store_id' => $lockedOnlineStore->id,
                    'branch_store_id' => $lockedBranch->id,
                    'sent_amount' => $this->money($amountCents),
                    'sent_by_user_id' => $actor->id,
                    'idempotency_key' => $idempotencyKey,
                    'request_fingerprint' => $fingerprint,
                    'sent_at' => $sentAt,
                ]);
                TreasuryMovement::query()->create([
                    'store_id' => $lockedOnlineStore->id,
                    'movement_type' => 'branch_settlement_sent',
                    'source_type' => 'branch_settlement',
                    'source_id' => $settlement->id,
                    'signed_amount' => '-'.$this->money($amountCents),
                    'recorded_by_user_id' => $actor->id,
                    'posted_at' => $sentAt,
                ]);

                $this->notifyBranchSend($lockedBranch, $settlement, $amountCents);

                return [
                    'settlement' => $this->mapSettlement($this->loadSettlement($settlement->id)),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            $existing = BranchSettlement::query()
                ->where('online_store_id', $onlineStore->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

            return [
                'settlement' => $this->mapSettlement($this->loadSettlement($existing->id)),
                'replayed' => true,
            ];
        }
    }

    /**
     * @param  array{amount: int|float|string, idempotency_key: string}  $data
     * @return array{settlement: array<string, mixed>, receipt: array<string, mixed>, replayed: bool}
     */
    public function receive(User $actor, int $settlementId, array $data): array
    {
        $candidate = BranchSettlement::query()->with(['branchStore', 'onlineStore'])->findOrFail($settlementId);
        $this->authorizeReceipt($actor, $candidate->branchStore);
        $amountCents = $this->toCents($data['amount']);
        if ($amountCents < 0) {
            throw ValidationException::withMessages(['amount' => 'Enter a non-negative amount.']);
        }
        $idempotencyKey = trim($data['idempotency_key']);
        $fingerprint = $this->fingerprint([
            'event_type' => 'receipt',
            'amount' => $this->money($amountCents),
            'recorded_by_user_id' => $actor->id,
            'actual_recipient_user_id' => $actor->id,
            'received_at_store_id' => $candidate->branch_store_id,
        ]);

        try {
            return DB::transaction(function () use ($actor, $candidate, $settlementId, $amountCents, $idempotencyKey, $fingerprint): array {
                $lockedStores = $this->lockStoresInOrder([$candidate->online_store_id, $candidate->branch_store_id]);
                $onlineStore = $lockedStores->get($candidate->online_store_id);
                $branch = $lockedStores->get($candidate->branch_store_id);
                if (! $onlineStore || ! $branch) {
                    throw new HttpException(404, 'A settlement location was not found.');
                }

                $settlement = BranchSettlement::query()
                    ->whereKey($settlementId)
                    ->with(['branchStore', 'onlineStore', 'sender', 'events.recordedBy', 'events.actualRecipient', 'events.receivedAtStore'])
                    ->lockForUpdate()
                    ->firstOrFail();
                $existing = $settlement->events()->where('idempotency_key', $idempotencyKey)->first();
                if ($existing) {
                    $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

                    return [
                        'settlement' => $this->mapSettlement($this->loadSettlement($settlement->id)),
                        'receipt' => $this->mapEvent($existing->load(['recordedBy', 'actualRecipient', 'receivedAtStore'])),
                        'replayed' => true,
                    ];
                }

                $balances = $this->settlementBalances($settlement);
                if ($balances['outstanding_cents'] <= 0) {
                    throw new HttpException(409, 'This settlement has no remaining amount to receive.');
                }
                if ($amountCents > $balances['outstanding_cents']) {
                    throw ValidationException::withMessages([
                        'amount' => 'The received amount exceeds the remaining amount on this settlement.',
                    ]);
                }

                $receivedAt = now();
                $event = $settlement->events()->create([
                    'event_type' => 'receipt',
                    'amount' => $this->money($amountCents),
                    'recorded_by_user_id' => $actor->id,
                    'actual_recipient_user_id' => $actor->id,
                    'received_at_store_id' => $branch->id,
                    'idempotency_key' => $idempotencyKey,
                    'request_fingerprint' => $fingerprint,
                    'created_at' => $receivedAt,
                    'updated_at' => $receivedAt,
                ]);
                if ($amountCents > 0) {
                    TreasuryMovement::query()->create([
                        'store_id' => $branch->id,
                        'movement_type' => 'branch_settlement_receipt',
                        'source_type' => 'branch_settlement_event',
                        'source_id' => $event->id,
                        'signed_amount' => $this->money($amountCents),
                        'recorded_by_user_id' => $actor->id,
                        'posted_at' => $receivedAt,
                    ]);
                }

                $this->notifyOnlineReceipt($settlement, $event, $actor, $amountCents);
                if (! $settlement->events->contains('event_type', 'receipt') && $amountCents < $this->toCents($settlement->sent_amount)) {
                    $this->notifyAdminMismatch($settlement, $branch, $amountCents, $this->toCents($settlement->sent_amount));
                }

                return [
                    'settlement' => $this->mapSettlement($this->loadSettlement($settlement->id)),
                    'receipt' => $this->mapEvent($event->fresh(['recordedBy', 'actualRecipient', 'receivedAtStore'])),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            $existing = BranchSettlementEvent::query()
                ->where('branch_settlement_id', $settlementId)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

            return [
                'settlement' => $this->mapSettlement($this->loadSettlement($settlementId)),
                'receipt' => $this->mapEvent($existing->load(['recordedBy', 'actualRecipient', 'receivedAtStore'])),
                'replayed' => true,
            ];
        }
    }

    /**
     * @param  array{amount: int|float|string, reason: string, idempotency_key: string}  $data
     * @return array{settlement: array<string, mixed>, resolution: array<string, mixed>, replayed: bool}
     */
    public function releaseShortfall(User $actor, int $settlementId, array $data): array
    {
        $this->ensureAdmin($actor);
        $candidate = BranchSettlement::query()->findOrFail($settlementId);
        $amountCents = $this->positiveAmountCents($data['amount'], 'amount');
        $reason = trim($data['reason']);
        $idempotencyKey = trim($data['idempotency_key']);
        $fingerprint = $this->fingerprint([
            'event_type' => 'shortfall_release',
            'amount' => $this->money($amountCents),
            'reason' => $reason,
            'recorded_by_user_id' => $actor->id,
        ]);

        try {
            return DB::transaction(function () use ($actor, $candidate, $settlementId, $amountCents, $reason, $idempotencyKey, $fingerprint): array {
                $lockedStores = $this->lockStoresInOrder([$candidate->online_store_id, $candidate->branch_store_id]);
                if (! $lockedStores->has($candidate->online_store_id) || ! $lockedStores->has($candidate->branch_store_id)) {
                    throw new HttpException(404, 'A settlement location was not found.');
                }

                $settlement = BranchSettlement::query()
                    ->whereKey($settlementId)
                    ->with(['branchStore', 'onlineStore', 'sender', 'events.recordedBy', 'events.actualRecipient', 'events.receivedAtStore'])
                    ->lockForUpdate()
                    ->firstOrFail();
                $existing = $settlement->events()->where('idempotency_key', $idempotencyKey)->first();
                if ($existing) {
                    $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

                    return [
                        'settlement' => $this->mapSettlement($this->loadSettlement($settlement->id)),
                        'resolution' => $this->mapEvent($existing->load(['recordedBy', 'actualRecipient', 'receivedAtStore'])),
                        'replayed' => true,
                    ];
                }

                $balances = $this->settlementBalances($settlement);
                if (! $settlement->events->contains('event_type', 'receipt') || $balances['outstanding_cents'] <= 0) {
                    throw new HttpException(409, 'This settlement has no shortfall awaiting review.');
                }
                if ($amountCents > $balances['outstanding_cents']) {
                    throw ValidationException::withMessages([
                        'amount' => 'The released amount exceeds the unresolved shortfall.',
                    ]);
                }

                $resolution = $settlement->events()->create([
                    'event_type' => 'shortfall_release',
                    'amount' => $this->money($amountCents),
                    'recorded_by_user_id' => $actor->id,
                    'reason' => $reason,
                    'idempotency_key' => $idempotencyKey,
                    'request_fingerprint' => $fingerprint,
                ]);

                return [
                    'settlement' => $this->mapSettlement($this->loadSettlement($settlement->id)),
                    'resolution' => $this->mapEvent($resolution->fresh(['recordedBy', 'actualRecipient', 'receivedAtStore'])),
                    'replayed' => false,
                ];
            }, attempts: 5);
        } catch (QueryException $exception) {
            $existing = BranchSettlementEvent::query()
                ->where('branch_settlement_id', $settlementId)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if (! $existing) {
                throw $exception;
            }

            $this->assertSameRequest($existing->request_fingerprint, $fingerprint);

            return [
                'settlement' => $this->mapSettlement($this->loadSettlement($settlementId)),
                'resolution' => $this->mapEvent($existing->load(['recordedBy', 'actualRecipient', 'receivedAtStore'])),
                'replayed' => true,
            ];
        }
    }

    /** @return Collection<int, Store> */
    private function lockStoresInOrder(array $storeIds): Collection
    {
        $storeIds = array_values(array_unique(array_map('intval', $storeIds)));
        sort($storeIds, SORT_NUMERIC);

        return Store::query()
            ->whereIn('id', $storeIds)
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->keyBy('id');
    }

    /** @return array<string, int|float> */
    private function balanceSummary(int $branchStoreId): array
    {
        $accruedCents = $this->toCents(DB::table('customer_return_visits')
            ->where('store_id', $branchStoreId)
            ->where('status', 'confirmed')
            ->sum('actual_paid'));
        $settlements = BranchSettlement::query()
            ->where('branch_store_id', $branchStoreId)
            ->with('events:id,branch_settlement_id,event_type,amount')
            ->get();

        $receivedCents = 0;
        $blockedCents = 0;
        $inTransitCents = 0;
        $shortageCents = 0;
        foreach ($settlements as $settlement) {
            $amounts = $this->settlementBalances($settlement);
            $receivedCents += $amounts['received_cents'];
            $blockedCents += $amounts['outstanding_cents'];
            if ($amounts['outstanding_cents'] > 0) {
                if (! $settlement->events->contains('event_type', 'receipt')) {
                    $inTransitCents += $amounts['outstanding_cents'];
                } else {
                    $shortageCents += $amounts['outstanding_cents'];
                }
            }
        }

        $receivableCents = max(0, $accruedCents - $receivedCents);

        return [
            'accrued_amount' => $this->fromCents($accruedCents),
            'received_amount' => $this->fromCents($receivedCents),
            'receivable_amount' => $this->fromCents($receivableCents),
            'blocked_amount' => $this->fromCents($blockedCents),
            'in_transit_amount' => $this->fromCents($inTransitCents),
            'shortage_amount' => $this->fromCents($shortageCents),
            'available_amount' => $this->fromCents(max(0, $receivableCents - $blockedCents)),
        ];
    }

    /** @return array{received_cents: int, released_cents: int, outstanding_cents: int} */
    private function settlementBalances(BranchSettlement $settlement): array
    {
        $receivedCents = $settlement->events
            ->where('event_type', 'receipt')
            ->sum(fn (BranchSettlementEvent $event): int => $this->toCents($event->amount));
        $releasedCents = $settlement->events
            ->where('event_type', 'shortfall_release')
            ->sum(fn (BranchSettlementEvent $event): int => $this->toCents($event->amount));

        return [
            'received_cents' => $receivedCents,
            'released_cents' => $releasedCents,
            'outstanding_cents' => max(0, $this->toCents($settlement->sent_amount) - $receivedCents - $releasedCents),
        ];
    }

    /** @return array<string, mixed> */
    private function mapSettlement(BranchSettlement $settlement): array
    {
        $settlement->loadMissing([
            'branchStore:id,name',
            'onlineStore:id,name',
            'sender:id,first_name,last_name',
            'events.recordedBy:id,first_name,last_name',
            'events.actualRecipient:id,first_name,last_name',
            'events.receivedAtStore:id,name',
        ]);
        $balances = $this->settlementBalances($settlement);
        $sentCents = $this->toCents($settlement->sent_amount);
        $status = $balances['outstanding_cents'] === 0
            ? ($balances['released_cents'] > 0 ? 'resolved' : 'received')
            : ($settlement->events->contains('event_type', 'receipt') ? 'shortage' : 'in_transit');

        return [
            'id' => $settlement->id,
            'reference' => $settlement->reference(),
            'branch' => $this->mapStore($settlement->branchStore),
            'online_store' => $this->mapStore($settlement->onlineStore),
            'sent_amount' => $this->fromCents($sentCents),
            'received_amount' => $this->fromCents($balances['received_cents']),
            'released_amount' => $this->fromCents($balances['released_cents']),
            'outstanding_amount' => $this->fromCents($balances['outstanding_cents']),
            'status' => $status,
            'sent_by' => ApiPresenter::fullName($settlement->sender?->first_name, $settlement->sender?->last_name),
            'sent_at' => $settlement->sent_at?->toIso8601String(),
            'events' => $settlement->events->map(fn (BranchSettlementEvent $event): array => $this->mapEvent($event))->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function mapEvent(BranchSettlementEvent $event): array
    {
        $event->loadMissing(['recordedBy:id,first_name,last_name', 'actualRecipient:id,first_name,last_name', 'receivedAtStore:id,name']);

        return [
            'id' => $event->id,
            'type' => $event->event_type,
            'amount' => $this->fromCents($this->toCents($event->amount)),
            'recorded_by' => ApiPresenter::fullName($event->recordedBy?->first_name, $event->recordedBy?->last_name),
            'actual_recipient' => ApiPresenter::fullName($event->actualRecipient?->first_name, $event->actualRecipient?->last_name),
            'received_at_store' => $event->receivedAtStore ? $this->mapStore($event->receivedAtStore) : null,
            'reason' => $event->reason,
            'at' => $event->created_at?->toIso8601String(),
        ];
    }

    /** @return array{id: int, name: string} */
    private function mapStore(Store $store): array
    {
        return ['id' => $store->id, 'name' => $store->name];
    }

    private function onlineStoreFor(User $actor): Store
    {
        if ($actor->type !== 'online-manager') {
            throw new HttpException(403, 'An online manager account is required.');
        }
        $store = $actor->storeManager?->store;
        if (! $store || $store->system_key !== 'online-store' || ApiPresenter::normalizeStoreStatus($store->status) !== 'active') {
            throw new HttpException(403, 'This manager is not assigned to the active online store.');
        }

        return $store;
    }

    private function branchStoreFor(User $actor): Store
    {
        if ($actor->type !== 'store-manager') {
            throw new HttpException(403, 'A branch manager account is required.');
        }
        $store = $actor->storeManager?->store;
        if (! $store || $store->kind !== 'physical' || ApiPresenter::normalizeStoreStatus($store->status) !== 'active') {
            throw new HttpException(403, 'This manager is not assigned to an active physical branch.');
        }

        return $store;
    }

    private function authorizeReceipt(User $actor, Store $branch): void
    {
        if ($actor->type === 'admin') {
            return;
        }
        if ($actor->type !== 'store-manager' || $this->branchStoreFor($actor)->id !== $branch->id) {
            throw new HttpException(403, 'Only the receiving branch manager or the actual site manager can confirm this receipt.');
        }
    }

    private function ensureAdmin(User $actor): void
    {
        if ($actor->type !== 'admin') {
            throw new HttpException(403, 'A store manager account is required to resolve a settlement shortfall.');
        }
    }

    private function notifyBranchSend(Store $branch, BranchSettlement $settlement, int $amountCents): void
    {
        $amount = $this->money($amountCents);
        SystemNotification::record(StaffNotificationKind::SettlementSent, [
            'reference' => $settlement->reference(),
            'amount' => $amount,
            'branch' => $branch->englishName(),
        ], [
            'audience' => 'store-manager',
            'store_id' => $branch->id,
            'type' => 'financial',
            'title' => 'دفعة تسوية بالطريق '.$settlement->reference(),
            'description' => sprintf('أرسل مدير المتجر الإلكتروني %s لفرع %s. عدّ المبلغ وأكد ما وصل فعلياً.', StaffText::money($amount), StaffText::name($branch->name)),
            'link' => '/store/?page=settlements&settlement='.$settlement->id,
        ]);
    }

    private function notifyOnlineReceipt(BranchSettlement $settlement, BranchSettlementEvent $event, User $actor, int $amountCents): void
    {
        $recipient = ApiPresenter::fullName($actor->first_name, $actor->last_name);
        $amount = $this->money($amountCents);
        SystemNotification::record(StaffNotificationKind::SettlementReceived, [
            'reference' => $settlement->reference(),
            'amount' => $amount,
            'branch' => $settlement->branchStore->englishName(),
            'recipient' => $recipient ?: null,
        ], [
            'audience' => 'online-manager',
            'store_id' => null,
            'type' => 'financial',
            'title' => 'استلام دفعة تسوية '.$settlement->reference(),
            'description' => sprintf('أكد %s استلام %s في %s.', $recipient ? StaffText::name($recipient) : 'مدير المتجر', StaffText::money($amount), StaffText::name($settlement->branchStore->name)),
            'link' => '/store/?page=settlements&settlement='.$settlement->id.'&event='.$event->id,
        ]);
    }

    private function notifyAdminMismatch(BranchSettlement $settlement, Store $branch, int $receivedCents, int $sentCents): void
    {
        $sent = $this->money($sentCents);
        $received = $this->money($receivedCents);
        $missing = $this->money(max(0, $sentCents - $receivedCents));
        SystemNotification::record(StaffNotificationKind::SettlementShort, [
            'reference' => $settlement->reference(),
            'branch' => $branch->englishName(),
            'sent' => $sent,
            'received' => $received,
            'missing' => $missing,
        ], [
            'audience' => 'admin',
            'store_id' => null,
            'type' => 'financial',
            'title' => 'نقص في دفعة تسوية '.$settlement->reference(),
            'description' => sprintf('أرسل الأونلاين %s إلى %s، ووصل %s فقط. الفرق البالغ %s قيد التحقق.', StaffText::money($sent), StaffText::name($branch->name), StaffText::money($received), StaffText::money($missing)),
            'link' => '/admin/?page=branch-settlements&settlement='.$settlement->id,
        ]);
    }

    private function settlementQuery()
    {
        return BranchSettlement::query()->with([
            'branchStore:id,name',
            'onlineStore:id,name',
            'sender:id,first_name,last_name',
            'events.recordedBy:id,first_name,last_name',
            'events.actualRecipient:id,first_name,last_name',
            'events.receivedAtStore:id,name',
        ]);
    }

    private function loadSettlement(int $id): BranchSettlement
    {
        return $this->settlementQuery()->findOrFail($id);
    }

    private function positiveAmountCents(mixed $amount, string $field): int
    {
        $cents = $this->toCents($amount);
        if ($cents <= 0) {
            throw ValidationException::withMessages([
                $field => 'Enter an amount greater than zero.',
            ]);
        }

        return $cents;
    }

    private function fingerprint(array $payload): string
    {
        return hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }

    private function assertSameRequest(string $storedFingerprint, string $requestFingerprint): void
    {
        if (! hash_equals($storedFingerprint, $requestFingerprint)) {
            throw new HttpException(409, 'The idempotency key was already used for different data.');
        }
    }

    private function money(int $cents): string
    {
        return number_format($cents / 100, 2, '.', '');
    }

    private function toCents(mixed $amount): int
    {
        return (int) round((float) $amount * 100);
    }

    private function fromCents(int $amount): float
    {
        return round($amount / 100, 2);
    }
}

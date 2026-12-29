<?php

namespace App\Services\inventory;

use App\Http\Resources\Inventory\FinishedTransfersPageResource;
use App\Http\Resources\Inventory\StockBalanceResource;
use App\Http\Resources\Inventory\StockLocationResource;
use App\Http\Resources\Inventory\StockTransferResource;
use App\Http\Resources\Inventory\TransferProductResource;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\RestockRequestAllocation;
use App\Models\RestockRequestEvent;
use App\Models\StockTransfer;
use App\Models\StockTransferEvent;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\User;
use App\Services\online\OrderPieces;
use App\Support\ApiPresenter;
use App\Support\RestockProgress;
use App\Support\StaffNotificationKind;
use App\Support\StaffText;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class StockTransferService
{
    /** What nothing can happen to any more. */
    private const FINISHED = ['received', 'resolved', 'cancelled'];

    /** A notification's title before the transfer's reference. Together they find the row a later step writes over. */
    private const NOTIFICATION_TITLES = [
        'incoming' => 'تحويل وارد',
        'shortage' => 'نقص في تحويل بضاعة',
        'follow_up' => 'متابعة نقص تحويل بضاعة',
        'cancelled' => 'إلغاء التحويل',
    ];

    public function __construct(
        private readonly FinishedTransferIndex $finishedTransferIndex,
        private readonly OrderPieces $orderPieces,
    ) {}

    /** @param bool $openOnly leaves the finished transfers out: a year of work holds hundreds of them */
    public function managerIndex(User $actor, bool $openOnly = false): array
    {
        $location = $this->assignedLocation($actor);
        $transfers = $this->transfersOf($location);

        return [
            'current_location' => StockLocationResource::make($location)->resolve(),
            'locations' => $this->activeLocations(),
            'products' => $this->productsAt($location->id),
            'balances' => $this->balancesAt($location->id),
            ...$this->listed($transfers, $openOnly),
        ];
    }

    /** One page of what is finished, at the reader's own place or everywhere for the admin. */
    public function finished(User $actor, array $filters): array
    {
        $visible = $actor->type === 'admin' ? StockTransfer::query() : $this->transfersOf($this->assignedLocation($actor));
        ['ids' => $ids, 'page' => $page] = $this->finishedTransferIndex->page($visible->whereIn('status', self::FINISHED), $filters);
        $rows = StockTransfer::query()->findMany($ids)->sortBy(fn (StockTransfer $transfer): int => array_search($transfer->id, $ids, true));

        return [
            'transfers' => $this->mapTransfers($rows),
            'page' => FinishedTransfersPageResource::make($page)->resolve(),
        ];
    }

    /** @param bool $openOnly as in `managerIndex` */
    public function adminIndex(User $actor, bool $openOnly = false): array
    {
        $this->ensureAdmin($actor);

        return [
            'current_location' => null,
            'locations' => $this->activeLocations(),
            'products' => Product::query()
                ->whereHas('stockBalances')
                ->withSum('stockBalances', 'quantity')
                ->orderBy('name')
                ->get()
                ->map(fn (Product $product): array => [
                    ...TransferProductResource::make($product)->resolve(),
                    'total_quantity' => (int) $product->stock_balances_sum_quantity,
                ])
                ->values()
                ->all(),
            'balances' => $this->balancesAt(),
            ...$this->listed(StockTransfer::query(), $openOnly),
        ];
    }

    /** @return Builder<StockTransfer> */
    private function transfersOf(Store $location): Builder
    {
        return StockTransfer::query()->where(fn (Builder $query) => $query
            ->where('from_store_id', $location->id)
            ->orWhere('to_store_id', $location->id));
    }

    /**
     * @param  Builder<StockTransfer>  $transfers
     * @return array{transfers: list<array<string, mixed>>, finished_count: int}
     */
    private function listed(Builder $transfers, bool $openOnly): array
    {
        return [
            'transfers' => $this->mapTransfers((clone $transfers)
                ->when($openOnly, fn (Builder $query) => $query->whereNotIn('status', self::FINISHED))
                ->latest('id')
                ->get()),
            'finished_count' => $transfers->whereIn('status', self::FINISHED)->count(),
        ];
    }

    public function createForManager(User $actor, array $data): array
    {
        $source = $this->assignedLocation($actor);

        return $this->create($actor, $source->id, (int) $data['to_store_id'], (int) $data['product_id'], (int) $data['quantity']);
    }

    public function createForAdmin(User $actor, array $data): array
    {
        $this->ensureAdmin($actor);

        return $this->create(
            $actor,
            (int) $data['from_store_id'],
            (int) $data['to_store_id'],
            (int) $data['product_id'],
            (int) $data['quantity'],
        );
    }

    public function ship(User $actor, int $transferId, string $idempotencyKey): array
    {
        return DB::transaction(function () use ($actor, $transferId, $idempotencyKey): array {
            $transfer = $this->lockTransfer($transferId);
            $this->authorizeLocationAction($actor, $transfer->fromStore, 'send');

            if ($this->hasEventKey($transfer, $idempotencyKey)) {
                return StockTransferResource::make($transfer->fresh())->resolve();
            }

            if ($transfer->status !== 'awaiting_sender') {
                return StockTransferResource::make($transfer)->resolve();
            }

            $balance = StoreStockBalance::query()
                ->where('product_id', $transfer->product_id)
                ->where('store_id', $transfer->from_store_id)
                ->lockForUpdate()
                ->first();

            if (! $balance || $balance->availableQuantity() < $transfer->quantity) {
                throw ValidationException::withMessages([
                    'quantity' => 'Available stock changed before shipment. Review the quantity and try again.',
                ]);
            }

            $reserved = StoreStockBalance::query()
                ->whereKey($balance->id)
                ->whereRaw('quantity - reserved_quantity >= ?', [$transfer->quantity])
                ->increment('reserved_quantity', $transfer->quantity, ['updated_at' => now()]);

            if ($reserved !== 1) {
                throw ValidationException::withMessages([
                    'quantity' => 'Available stock changed before shipment. Review the quantity and try again.',
                ]);
            }

            $transfer->forceFill([
                'status' => 'in_transit',
                'shipped_by_user_id' => $actor->id,
                'shipped_at' => now(),
            ])->save();

            $this->recordEvent($transfer, $actor, 'shipped', $transfer->quantity, null, $idempotencyKey);
            $this->notifyLocation($transfer, $transfer->toStore, 'incoming', StaffNotificationKind::TransferShipped, [
                'product' => $this->englishProductName($transfer),
                'quantity' => $transfer->quantity,
            ], sprintf(
                'أُرسل إليك %s من %s. افتح التحويل لتأكيد ما عُدّ فعلياً.',
                StaffText::count('piece', $transfer->quantity),
                StaffText::name($transfer->product_name),
            ));

            return StockTransferResource::make($transfer->fresh())->resolve();
        }, attempts: 5);
    }

    public function receive(User $actor, int $transferId, int $quantity, string $idempotencyKey): array
    {
        return DB::transaction(function () use ($actor, $transferId, $quantity, $idempotencyKey): array {
            $transfer = $this->lockTransfer($transferId);
            $this->authorizeLocationAction($actor, $transfer->toStore, 'receive');

            if ($this->hasEventKey($transfer, $idempotencyKey)) {
                return StockTransferResource::make($transfer->fresh())->resolve();
            }

            if ($transfer->neverLeft() || ! in_array($transfer->status, ['in_transit', 'shortage'], true)) {
                throw new HttpException(409, 'This transfer is not awaiting receipt.');
            }

            if ($quantity > $transfer->receivableQuantity()) {
                throw ValidationException::withMessages([
                    'quantity' => 'The received quantity exceeds the unverified amount available on this transfer.',
                ]);
            }

            [$sourceBalance, $destinationBalance] = $this->lockTransferBalances(
                $transfer->product_id,
                $transfer->from_store_id,
                $transfer->to_store_id,
            );

            if ($this->takeOut($sourceBalance, $quantity) !== 1) {
                throw new HttpException(409, 'The reserved source stock no longer matches this transfer.');
            }

            // What an order still waits for goes to the order, not into the stock (ADR 0064).
            $toOrder = $transfer->orderPiece !== null && $this->orderPieces->receiveLate($transfer->orderPiece, $quantity, $actor);
            if (! $toOrder) {
                StoreStockBalance::query()
                    ->whereKey($destinationBalance->id)
                    ->increment('quantity', $quantity, ['updated_at' => now()]);
            }

            $hadOpenShortage = $transfer->status === 'shortage';
            $transfer->received_quantity += $quantity;
            $this->setCompletionState($transfer);
            $transfer->save();
            $this->recordEvent($transfer, $actor, $toOrder ? 'receipt_for_order' : 'receipt', $quantity, null, $idempotencyKey);
            $this->syncRestockLineCompletion($transfer);
            $this->announceOrder($transfer);

            if ($transfer->status === 'shortage') {
                $this->notifyShortage($transfer);
                $this->notifyRecipientReceipt($transfer);
            } elseif ($transfer->completed_at && $hadOpenShortage) {
                $this->notifyResolved($transfer);
            } elseif ($transfer->completed_at) {
                $this->notifyRecipientReceipt($transfer);
            }

            return StockTransferResource::make($transfer->fresh())->resolve();
        }, attempts: 5);
    }

    public function reportFound(User $actor, int $transferId, int $quantity, string $idempotencyKey): array
    {
        return DB::transaction(function () use ($actor, $transferId, $quantity, $idempotencyKey): array {
            $transfer = $this->lockTransfer($transferId);
            $this->authorizeLocationAction($actor, $transfer->fromStore, 'send');

            if ($this->hasEventKey($transfer, $idempotencyKey)) {
                return StockTransferResource::make($transfer->fresh())->resolve();
            }

            if ($transfer->status !== 'shortage') {
                throw new HttpException(409, 'This transfer has no open shortage.');
            }

            $pendingFound = max(0, $transfer->found_reported_quantity - $transfer->found_resolved_quantity);
            $unreported = max(0, $transfer->outstandingQuantity() - $pendingFound);
            if ($quantity > $unreported) {
                throw ValidationException::withMessages([
                    'quantity' => 'The reported quantity exceeds the unresolved shortage.',
                ]);
            }

            $transfer->increment('found_reported_quantity', $quantity);
            $transfer->refresh();
            $this->recordEvent($transfer, $actor, 'found_reported', $quantity, null, $idempotencyKey);
            $found = ['product' => $this->englishProductName($transfer), 'found' => $quantity];
            $this->notifyLocation($transfer, $transfer->fromStore, 'shortage', StaffNotificationKind::TransferFoundReported, $found, sprintf(
                'أبلغت عن العثور على %s من %s. بانتظار اعتماد مدير المتاجر.',
                StaffText::count('piece', $quantity, afterPreposition: true),
                StaffText::name($transfer->product_name),
            ));
            // Where pieces of an order go is known only when they are approved: the order may have another source by then.
            $orderNumber = $transfer->neverLeft() ? $this->orderNumber($transfer) : null;
            $this->notifyLocation($transfer, $this->adminLocation(), 'follow_up', StaffNotificationKind::TransferFoundToApprove, [
                ...$found,
                'sender' => $transfer->fromStore->englishName(),
                'order_number' => $orderNumber,
            ], sprintf(
                'أبلغ المرسل في %s عن العثور على %s من %s%s',
                StaffText::name($transfer->fromStore->name),
                StaffText::count('piece', $quantity, afterPreposition: true),
                StaffText::name($transfer->product_name),
                $orderNumber === null ? '. بانتظار اعتمادك لتعود إلى رصيده المتاح.' : ' للطلب '.StaffText::code($orderNumber).'. بانتظار اعتمادك.',
            ));

            return StockTransferResource::make($transfer)->resolve();
        }, attempts: 5);
    }

    public function resolveFound(User $actor, int $transferId, int $quantity, string $idempotencyKey): array
    {
        $this->ensureAdmin($actor);

        return DB::transaction(function () use ($actor, $transferId, $quantity, $idempotencyKey): array {
            $transfer = $this->lockTransfer($transferId);

            if ($this->hasEventKey($transfer, $idempotencyKey)) {
                return StockTransferResource::make($transfer->fresh())->resolve();
            }

            if ($transfer->status !== 'shortage' || $quantity > ($transfer->found_reported_quantity - $transfer->found_resolved_quantity)) {
                throw ValidationException::withMessages([
                    'quantity' => 'The approved amount must not exceed what the sender reported finding.',
                ]);
            }

            // What never left is prepared for the order again, if that still waits: then it leaves the books, as at checkout.
            $toOrder = $transfer->neverLeft() && $this->orderPieces->prepareAgain($transfer->orderPiece, $quantity, $actor);
            $sourceBalance = $this->lockBalance($transfer->product_id, $transfer->from_store_id);
            $released = $toOrder ? $this->takeOut($sourceBalance, $quantity) : StoreStockBalance::query()
                ->whereKey($sourceBalance->id)
                ->where('reserved_quantity', '>=', $quantity)
                ->decrement('reserved_quantity', $quantity, ['updated_at' => now()]);

            if ($released !== 1) {
                throw new HttpException(409, 'The reserved source stock no longer matches this transfer.');
            }

            $transfer->found_resolved_quantity += $quantity;
            $this->setCompletionState($transfer);
            $transfer->save();
            $this->recordEvent($transfer, $actor, $toOrder ? 'found_for_order' : 'found_released', $quantity, null, $idempotencyKey);
            if ($transfer->orderPiece && ! $toOrder) {
                $this->orderPieces->restoreWarehouseAllowance($transfer->product_id, $transfer->from_store_id, $quantity);
            }
            $this->announceOrder($transfer);

            if ($transfer->completed_at) {
                $this->notifyResolved($transfer);
            } else {
                $this->notifyShortage($transfer);
            }

            return StockTransferResource::make($transfer->fresh())->resolve();
        }, attempts: 5);
    }

    public function resolveLost(User $actor, int $transferId, int $quantity, string $reason, string $idempotencyKey): array
    {
        $this->ensureAdmin($actor);

        return DB::transaction(function () use ($actor, $transferId, $quantity, $reason, $idempotencyKey): array {
            $transfer = $this->lockTransfer($transferId);

            if ($this->hasEventKey($transfer, $idempotencyKey)) {
                return StockTransferResource::make($transfer->fresh())->resolve();
            }

            $pendingFound = max(0, $transfer->found_reported_quantity - $transfer->found_resolved_quantity);
            $unclaimed = max(0, $transfer->outstandingQuantity() - $pendingFound);
            if ($transfer->status !== 'shortage' || $quantity > $unclaimed) {
                throw ValidationException::withMessages([
                    'quantity' => 'The lost quantity exceeds the unverified shortage.',
                ]);
            }

            $sourceBalance = $this->lockBalance($transfer->product_id, $transfer->from_store_id);
            if ($this->takeOut($sourceBalance, $quantity) !== 1) {
                throw new HttpException(409, 'The reserved source stock no longer matches this transfer.');
            }

            $transfer->lost_quantity += $quantity;
            $this->setCompletionState($transfer);
            $transfer->save();
            $this->recordEvent($transfer, $actor, 'lost', $quantity, $reason, $idempotencyKey);
            $this->announceOrder($transfer);

            if ($transfer->completed_at) {
                $this->notifyResolved($transfer);
            } else {
                $this->notifyShortage($transfer);
            }

            return StockTransferResource::make($transfer->fresh())->resolve();
        }, attempts: 5);
    }

    /**
     * Cancels a transfer still awaiting its sender (#243). Nothing is reserved before shipment, so
     * only the plan goes: its quantity stops counting against the sender's planning capacity, and
     * the closed transfer no longer blocks deleting its product. A transfer allocated to a restock
     * line reopens that line for the quantity that will not arrive (16.7).
     */
    public function cancel(User $actor, int $transferId, string $idempotencyKey): array
    {
        return DB::transaction(function () use ($actor, $transferId, $idempotencyKey): array {
            $transfer = $this->lockTransfer($transferId);
            $this->authorizeCancel($actor, $transfer);

            if ($this->hasEventKey($transfer, $idempotencyKey)) {
                return StockTransferResource::make($transfer->fresh())->resolve();
            }

            if ($transfer->status !== 'awaiting_sender') {
                $this->refuse(409, 'transfer.not_cancellable', 'Only a transfer awaiting its sender can be cancelled.');
            }

            $transfer->forceFill([
                'status' => 'cancelled',
                'completed_at' => now(),
            ])->save();
            $this->recordEvent($transfer, $actor, 'cancelled', null, null, $idempotencyKey);
            $this->reopenRestockLine($transfer, $actor);
            $this->notifyCancelled($transfer, $actor);

            return StockTransferResource::make($transfer->fresh())->resolve();
        }, attempts: 5);
    }

    /**
     * «وصل أقل» at the hand-over of an order's pieces (ADR 0064): the missing ones are followed up on the record that every
     * short transfer has. It begins at the hand-over, which is when the pieces left.
     *
     * @param  int  $received  how many of the hand-over arrived
     */
    public function followUpMissing(OrderItemAllocation $missing, int $received, User $actor): void
    {
        $transfer = $this->openFollowUp($missing, [
            'quantity' => $received + $missing->quantity,
            'received_quantity' => $received,
            'created_by_user_id' => $missing->handed_off_by_user_id,
            'shipped_by_user_id' => $missing->handed_off_by_user_id,
            'shipped_at' => $missing->handed_off_at,
            'created_at' => $missing->handed_off_at,
        ]);
        $transfer->events()->make()->forceFill([
            'user_id' => $missing->handed_off_by_user_id,
            'event_type' => 'shipped',
            'quantity' => $transfer->quantity,
            'created_at' => $missing->handed_off_at,
        ])->save();
        $this->recordEvent($transfer, $actor, 'receipt_for_order', $received);
        $this->notifyShortage($transfer);
    }

    /** «تبليغ نقص»: a place cannot find pieces of an order. They never left, so the record has no dispatch (ADR 0064). */
    public function followUpAtItsPlace(OrderItemAllocation $missing, User $actor): void
    {
        $transfer = $this->openFollowUp($missing, ['quantity' => $missing->quantity, 'created_by_user_id' => $actor->id]);
        $this->recordEvent($transfer, $actor, 'shortage_reported', $missing->quantity, $missing->shortage_note);
        $this->notifyShortage($transfer);
    }

    /**
     * The order had taken the missing pieces out of the books. They stand there again, held, until somebody finds them or the
     * admin writes them off (ADR 0010).
     *
     * @param  array<string, mixed>  $sent  how many the record is about, and who sent them when
     */
    private function openFollowUp(OrderItemAllocation $missing, array $sent): StockTransfer
    {
        $product = $missing->productCart->product;
        if (! $product) {
            throw new HttpException(409, 'The product card of these pieces is no longer there.');
        }
        StoreStockBalance::query()->firstOrCreate(
            ['product_id' => $product->id, 'store_id' => $missing->store_id],
            ['quantity' => 0, 'reserved_quantity' => 0],
        );
        StoreStockBalance::query()->whereKey($this->lockBalance($product->id, $missing->store_id)->id)->update([
            'quantity' => DB::raw('quantity + '.$missing->quantity),
            'reserved_quantity' => DB::raw('reserved_quantity + '.$missing->quantity),
            'updated_at' => now(),
        ]);

        $transfer = (new StockTransfer)->forceFill([
            'order_item_allocation_id' => $missing->id,
            'from_store_id' => $missing->store_id,
            'to_store_id' => Store::query()->where('system_key', 'online-store')->firstOrFail()->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'product_image' => $product->image,
            'status' => 'shortage',
            ...$sent,
        ]);
        $transfer->save();

        return $transfer;
    }

    private function create(User $actor, int $sourceId, int $destinationId, int $productId, int $quantity): array
    {
        if ($sourceId === $destinationId) {
            throw ValidationException::withMessages([
                'to_store_id' => 'The sender and destination must be different locations.',
            ]);
        }

        $product = Product::query()->findOrFail($productId);

        return DB::transaction(function () use ($actor, $sourceId, $destinationId, $product, $quantity): array {
            // ADR 0071. Only a new transfer needs two active sites. Lock in the same order in both directions.
            $sites = Store::query()->whereKey([$sourceId, $destinationId])->orderBy('id')->lockForUpdate()->get();
            $source = $sites->findOrFail($sourceId);
            $destination = $sites->findOrFail($destinationId);
            if ($actor->type !== 'admin' && ! $source->isActive()) {
                throw new HttpException(403, 'This manager is not assigned to an active location.');
            }
            foreach (['from_store_id' => $source, 'to_store_id' => $destination] as $field => $site) {
                if (! $site->isActive()) {
                    throw ValidationException::withMessages([$field => 'The selected location is not active.']);
                }
            }
            $balance = StoreStockBalance::query()
                ->where('product_id', $product->id)
                ->where('store_id', $source->id)
                ->lockForUpdate()
                ->first();

            $awaitingSender = StockTransfer::query()
                ->where('product_id', $product->id)
                ->where('from_store_id', $source->id)
                ->where('status', 'awaiting_sender')
                ->sum('quantity');

            if (! $balance || max(0, $balance->availableQuantity() - (int) $awaitingSender) < $quantity) {
                throw ValidationException::withMessages([
                    'quantity' => 'The requested quantity exceeds stock available at the sender.',
                ]);
            }

            $transfer = StockTransfer::query()->create([
                'from_store_id' => $source->id,
                'to_store_id' => $destination->id,
                'product_id' => $product->id,
                'product_name' => $product->name,
                'product_image' => $product->image,
                'quantity' => $quantity,
                'status' => 'awaiting_sender',
                'created_by_user_id' => $actor->id,
            ]);

            $this->recordEvent($transfer, $actor, 'created');

            return StockTransferResource::make($transfer)->resolve();
        }, attempts: 5);
    }

    private function setCompletionState(StockTransfer $transfer): void
    {
        if ($transfer->outstandingQuantity() === 0) {
            $transfer->status = $transfer->found_resolved_quantity + $transfer->lost_quantity > 0
                ? 'resolved'
                : 'received';
            $transfer->completed_at = now();

            return;
        }

        $transfer->status = 'shortage';
        $transfer->completed_at = null;
    }

    private function syncRestockLineCompletion(StockTransfer $transfer): void
    {
        $allocation = RestockRequestAllocation::query()
            ->where('stock_transfer_id', $transfer->id)
            ->first();
        if (! $allocation) {
            return;
        }

        $line = ProductRequest::query()
            ->whereKey($allocation->product_request_id)
            ->lockForUpdate()
            ->first();
        if (! $line || $line->quantity === null) {
            return;
        }

        $received = RestockRequestAllocation::query()
            ->join('stock_transfers', 'stock_transfers.id', '=', 'restock_request_allocations.stock_transfer_id')
            ->where('restock_request_allocations.product_request_id', $line->id)
            ->sum('stock_transfers.received_quantity');

        if ((int) $received >= (int) $line->quantity) {
            $line->forceFill([
                'status' => 'fulfilled',
                'decision' => 'fulfilled',
            ])->save();
        }
    }

    /**
     * 16.7: the restock line of a cancelled transfer opens again for the quantity that will not
     * arrive, so the admin can fill it from another source. A line awaiting purchase keeps that
     * state; a line that already has what it asked for stays fulfilled. Reopening a closed line
     * drops its closed remainder: the whole unmet quantity is open again.
     */
    private function reopenRestockLine(StockTransfer $transfer, User $actor): void
    {
        $allocation = RestockRequestAllocation::query()
            ->where('stock_transfer_id', $transfer->id)
            ->first();
        if (! $allocation) {
            return;
        }

        $line = ProductRequest::query()
            ->whereKey($allocation->product_request_id)
            ->lockForUpdate()
            ->first();
        if (! $line) {
            return;
        }

        $allocations = $line->restockAllocations()->with('transfer')->get();
        $progress = RestockProgress::fromAllocations($allocations);
        $unmet = $line->quantity === null ? null : (int) $line->quantity - $progress['received'] - $progress['outstanding'];
        $reopen = match ($line->status) {
            'pending', 'partially_fulfilled' => true,
            'fulfilled', 'closed' => $unmet === null || $unmet > 0,
            default => false,
        };

        if ($reopen) {
            $wasClosed = in_array($line->status, ['fulfilled', 'closed'], true);
            $line->forceFill([
                'status' => RestockProgress::live($allocations)->isNotEmpty() ? 'partially_fulfilled' : 'pending',
                'decision' => $wasClosed ? 'reopened' : $line->decision,
                'restock_close_reason' => $line->status === 'closed' ? null : $line->restock_close_reason,
                'restock_closed_quantity' => $line->status === 'closed' ? null : $line->restock_closed_quantity,
            ])->save();
        }

        // The cancel's own key is the transfer's; one transfer is cancelled once.
        RestockRequestEvent::query()->create([
            'product_request_id' => $line->id,
            'actor_user_id' => $actor->id,
            'allocation_id' => $allocation->id,
            'actor_name' => trim($actor->first_name.' '.$actor->last_name),
            'action' => 'transfer_cancelled',
            'idempotency_key' => 'transfer-cancelled:'.$transfer->id,
        ]);
    }

    /** The order's page shows what became of its missing pieces. */
    private function announceOrder(StockTransfer $transfer): void
    {
        if ($transfer->orderPiece) {
            $this->orderPieces->announceStatus((int) $transfer->orderPiece->productCart->cart_id);
        }
    }

    private function lockTransfer(int $transferId): StockTransfer
    {
        return StockTransfer::query()
            ->with(['fromStore', 'toStore', 'orderPiece' => fn ($piece) => $piece->lockForUpdate(), 'orderPiece.productCart.cart'])
            ->whereKey($transferId)
            ->lockForUpdate()
            ->firstOrFail();
    }

    private function lockBalance(int $productId, int $locationId): StoreStockBalance
    {
        return StoreStockBalance::query()
            ->where('product_id', $productId)
            ->where('store_id', $locationId)
            ->lockForUpdate()
            ->firstOrFail();
    }

    /** Held pieces that leave the place for good. Returns 1, or 0 when it does not hold as many. */
    private function takeOut(StoreStockBalance $balance, int $quantity): int
    {
        return StoreStockBalance::query()
            ->whereKey($balance->id)
            ->where('quantity', '>=', $quantity)
            ->where('reserved_quantity', '>=', $quantity)
            ->update([
                'quantity' => DB::raw('quantity - '.$quantity),
                'reserved_quantity' => DB::raw('reserved_quantity - '.$quantity),
                'updated_at' => now(),
            ]);
    }

    /** @return array{StoreStockBalance,StoreStockBalance} source then destination */
    private function lockTransferBalances(int $productId, int $sourceId, int $destinationId): array
    {
        StoreStockBalance::query()->firstOrCreate(
            ['product_id' => $productId, 'store_id' => $destinationId],
            ['quantity' => 0, 'reserved_quantity' => 0],
        );

        $balances = StoreStockBalance::query()
            ->where('product_id', $productId)
            ->whereIn('store_id', [$sourceId, $destinationId])
            ->orderBy('product_id')
            ->orderBy('store_id')
            ->lockForUpdate()
            ->get()
            ->keyBy('store_id');

        $sourceBalance = $balances->get($sourceId);
        $destinationBalance = $balances->get($destinationId);
        if (! $sourceBalance || ! $destinationBalance) {
            throw new HttpException(409, 'The stock balance for this transfer is missing.');
        }

        return [$sourceBalance, $destinationBalance];
    }

    private function assignedLocation(User $actor): Store
    {
        if (! in_array($actor->type, ['store-manager', 'online-manager'], true)) {
            throw new HttpException(403, 'A location manager account is required.');
        }

        $location = $actor->storeManager?->store;
        if (! $location || ($actor->type === 'online-manager' && ! $location->isActive())) {
            throw new HttpException(403, 'This manager is not assigned to an active location.');
        }

        if ($actor->type === 'online-manager' && $location->system_key !== 'online-store') {
            throw new HttpException(403, 'The online manager must be assigned to the online store.');
        }

        if ($actor->type === 'store-manager' && $location->kind !== 'physical') {
            throw new HttpException(403, 'The store manager must be assigned to a physical branch.');
        }

        return $location;
    }

    private function authorizeLocationAction(User $actor, Store $location, string $action): void
    {
        if ($actor->type === 'admin') {
            if ($location->system_key !== 'central-warehouse') {
                throw new HttpException(403, 'The admin can confirm this action only for the warehouse.');
            }

            return;
        }

        $assigned = $this->assignedLocation($actor);
        if ($assigned->id !== $location->id) {
            throw new HttpException(403, 'This transfer does not involve your assigned location.');
        }

        if ($action === 'send' && $location->system_key === 'central-warehouse') {
            throw new HttpException(403, 'Only an admin can send stock from the warehouse.');
        }
    }

    /**
     * The admin cancels any transfer awaiting its sender. A location manager cancels only a
     * transfer its own location planned to send; one the admin directed stays the admin's call.
     */
    private function authorizeCancel(User $actor, StockTransfer $transfer): void
    {
        if ($actor->type === 'admin') {
            return;
        }

        $assigned = $this->assignedLocation($actor);
        if ($assigned->id !== $transfer->from_store_id) {
            throw new HttpException(403, 'Only the sending location can cancel this transfer.');
        }

        if (! $transfer->creator || $transfer->creator->type === 'admin') {
            throw new HttpException(403, 'Only an admin can cancel a transfer the admin directed.');
        }
    }

    /** A refusal the UI tells apart by `error_code`. */
    private function refuse(int $status, string $code, string $message): never
    {
        throw new HttpResponseException(response()->json([
            'message' => $message,
            'error_code' => $code,
        ], $status));
    }

    private function ensureAdmin(User $actor): void
    {
        if ($actor->type !== 'admin') {
            throw new HttpException(403, 'An admin account is required.');
        }
    }

    /** @return array<int, array<string, mixed>> */
    private function activeLocations(): array
    {
        return Store::query()
            ->orderBy('name')
            ->get()
            ->filter(fn (Store $store): bool => ApiPresenter::normalizeStoreStatus($store->status) === 'active')
            ->map(fn (Store $store): array => StockLocationResource::make($store)->resolve())
            ->values()
            ->all();
    }

    /** @return array<int, array<string, mixed>> */
    private function productsAt(int $locationId): array
    {
        return StoreStockBalance::query()
            ->with('product')
            ->where('store_id', $locationId)
            ->orderBy('product_id')
            ->get()
            ->filter(fn (StoreStockBalance $balance): bool => $balance->product !== null)
            ->map(fn (StoreStockBalance $balance): array => TransferProductResource::make($balance->product)->resolve())
            ->values()
            ->all();
    }

    /** @return array<int, array<string, mixed>> */
    private function balancesAt(?int $locationId = null): array
    {
        $awaited = $this->awaitedPieces($locationId);

        return StoreStockBalance::query()
            ->with(['product', 'store'])
            ->when($locationId, fn ($query) => $query->where('store_id', $locationId))
            ->orderBy('store_id')
            ->orderBy('product_id')
            ->get()
            ->filter(fn (StoreStockBalance $balance): bool => $balance->product !== null && $balance->store !== null)
            ->map(fn (StoreStockBalance $balance): array => (new StockBalanceResource($balance, $awaited["{$balance->store_id}:{$balance->product_id}"] ?? 0))->resolve())
            ->values()
            ->all();
    }

    /**
     * The pieces that open orders miss at each place: a stock list marks an empty place only where somebody waits (#404).
     *
     * @return array<string, int> by `store:product`
     */
    private function awaitedPieces(?int $locationId): array
    {
        return OrderItemAllocation::query()
            ->join('product_carts', 'product_carts.id', '=', 'order_item_allocations.product_cart_id')
            ->join('carts', 'carts.id', '=', 'product_carts.cart_id')
            ->where('order_item_allocations.fulfillment_status', 'shortage')
            ->whereNotNull('carts.status')
            ->whereNotIn('carts.status', ApiPresenter::orderStatusAliases(ApiPresenter::CLOSED_ORDER_STATUSES))
            ->when($locationId, fn ($query) => $query->where('order_item_allocations.store_id', $locationId))
            ->groupBy('order_item_allocations.store_id', 'product_carts.product_id')
            ->selectRaw('order_item_allocations.store_id, product_carts.product_id, SUM(order_item_allocations.quantity) as pieces')
            ->toBase()
            ->get()
            ->mapWithKeys(fn (object $row): array => ["{$row->store_id}:{$row->product_id}" => (int) $row->pieces])
            ->all();
    }

    /** @param  Collection<int, StockTransfer>  $transfers
     * @return array<int, array<string, mixed>>
     */
    private function mapTransfers(Collection $transfers): array
    {
        return $transfers
            ->loadMissing(StockTransferResource::RELATIONS)
            ->map(fn (StockTransfer $transfer): array => StockTransferResource::make($transfer)->resolve())
            ->values()
            ->all();
    }

    private function recordEvent(
        StockTransfer $transfer,
        User $actor,
        string $type,
        ?int $quantity = null,
        ?string $reason = null,
        ?string $idempotencyKey = null,
    ): StockTransferEvent {
        return $transfer->events()->create([
            'user_id' => $actor->id,
            'event_type' => $type,
            'quantity' => $quantity,
            'reason' => $reason,
            'idempotency_key' => $idempotencyKey,
        ]);
    }

    private function hasEventKey(StockTransfer $transfer, string $idempotencyKey): bool
    {
        return StockTransferEvent::query()
            ->where('stock_transfer_id', $transfer->id)
            ->where('idempotency_key', $idempotencyKey)
            ->exists();
    }

    private function notifyShortage(StockTransfer $transfer): void
    {
        if ($transfer->neverLeft()) {
            $this->notifyFollowUp($transfer, StaffNotificationKind::TransferNeverLeft, [
                'product' => $this->englishProductName($transfer),
                'sender' => $transfer->fromStore->englishName(),
                'remaining' => $transfer->outstandingQuantity(),
                'order_number' => $this->orderNumber($transfer),
            ], sprintf(
                'الناقص %s من %s في %s للطلب %s. الكمية محجوزة وقيد التحقق.',
                StaffText::count('piece', $transfer->outstandingQuantity()),
                StaffText::name($transfer->product_name),
                StaffText::name($transfer->fromStore->name),
                StaffText::code($this->orderNumber($transfer)),
            ));

            return;
        }

        $values = [
            'product' => $this->englishProductName($transfer),
            'quantity' => $transfer->quantity,
            'received' => $transfer->received_quantity,
            'remaining' => $transfer->outstandingQuantity(),
        ];
        $description = sprintf(
            'المرسل %s من %s، والواصل %s، والمتبقي %s قيد التحقق.',
            StaffText::count('piece', $transfer->quantity),
            StaffText::name($transfer->product_name),
            StaffText::count('piece', $transfer->received_quantity),
            StaffText::count('piece', $transfer->outstandingQuantity()),
        );

        $this->notifyFollowUp($transfer, StaffNotificationKind::TransferShort, $values, $description);
    }

    /**
     * Those who follow a shortage up: its sender and the admin.
     *
     * @param  array<string, mixed>  $values
     */
    private function notifyFollowUp(StockTransfer $transfer, StaffNotificationKind $kind, array $values, string $description): void
    {
        $this->notifyLocation($transfer, $transfer->fromStore, $this->senderTitle($transfer), $kind, $values, $description);
        $this->notifyLocation($transfer, $this->adminLocation(), 'follow_up', $kind, $values, $description);
    }

    private function notifyResolved(StockTransfer $transfer): void
    {
        if ($transfer->neverLeft()) {
            $this->notifyFollowUp($transfer, StaffNotificationKind::TransferNeverLeftResolved, [
                'product' => $this->englishProductName($transfer),
                'found' => $transfer->found_resolved_quantity,
                'lost' => $transfer->lost_quantity,
                'order_number' => $this->orderNumber($transfer),
            ], sprintf(
                'أُغلقت المتابعة. من %s للطلب %s: الموجود %d والمفقود %d.',
                StaffText::name($transfer->product_name),
                StaffText::code($this->orderNumber($transfer)),
                $transfer->found_resolved_quantity,
                $transfer->lost_quantity,
            ));

            return;
        }

        $values = ['quantity' => $transfer->quantity, 'received' => $transfer->received_quantity];
        $description = sprintf(
            'أُغلقت المتابعة. المرسل %s والواصل %s، وسُوّي المتبقي بحسب نتيجة التحقق.',
            StaffText::count('piece', $transfer->quantity),
            StaffText::count('piece', $transfer->received_quantity),
        );

        $this->notifyFollowUp($transfer, StaffNotificationKind::TransferResolved, $values, $description);
        $this->notifyLocation($transfer, $transfer->toStore, 'incoming', StaffNotificationKind::TransferResolved, $values, $description);
    }

    /** Tells every location on the transfer except the one that cancelled it. */
    private function notifyCancelled(StockTransfer $transfer, User $actor): void
    {
        $actorLocationId = $actor->type === 'admin'
            ? $this->adminLocation()->id
            : $this->assignedLocation($actor)->id;
        $values = ['product' => $this->englishProductName($transfer), 'quantity' => $transfer->quantity];
        $description = sprintf(
            'قبل إرساله: %s من %s. لم تتحرك أي كمية.',
            StaffText::count('piece', $transfer->quantity),
            StaffText::name($transfer->product_name),
        );

        foreach ([$transfer->fromStore, $transfer->toStore] as $location) {
            if ($location->id !== $actorLocationId) {
                $this->notifyLocation($transfer, $location, 'cancelled', StaffNotificationKind::TransferCancelled, $values, $description);
            }
        }
    }

    private function notifyRecipientReceipt(StockTransfer $transfer): void
    {
        $product = StaffText::name($transfer->product_name);
        $values = ['product' => $this->englishProductName($transfer), 'received' => $transfer->received_quantity];
        [$kind, $values, $description] = $transfer->status === 'shortage'
            ? [
                StaffNotificationKind::TransferReceivedShort,
                [...$values, 'remaining' => $transfer->outstandingQuantity()],
                sprintf(
                    'سُجل استلام %s من %s. المتبقي %s، وهو محجوز وقيد التحقق.',
                    StaffText::count('piece', $transfer->received_quantity, afterPreposition: true),
                    $product,
                    StaffText::count('piece', $transfer->outstandingQuantity()),
                ),
            ]
            : [
                StaffNotificationKind::TransferReceived,
                [...$values, 'quantity' => $transfer->quantity],
                sprintf(
                    'اكتمل استلام %s: الواصل %s من أصل %s.',
                    $product,
                    StaffText::count('piece', $transfer->received_quantity),
                    StaffText::count('piece', $transfer->quantity, afterPreposition: true),
                ),
            ];

        $this->notifyLocation($transfer, $transfer->toStore, 'incoming', $kind, $values, $description);
    }

    private function orderNumber(StockTransfer $transfer): string
    {
        return ApiPresenter::orderNumber($transfer->orderPiece->productCart->cart);
    }

    private function senderTitle(StockTransfer $transfer): string
    {
        return $transfer->fromStore->system_key === 'central-warehouse' ? 'follow_up' : 'shortage';
    }

    /** ADR 0038: the product's English name, else the name kept with the transfer. */
    private function englishProductName(StockTransfer $transfer): string
    {
        return $transfer->product?->english_name ?? $transfer->product_name;
    }

    /**
     * One notification per transfer, title and location: a later step writes over the earlier one. Its link opens the
     * transfer itself.
     *
     * @param  key-of<self::NOTIFICATION_TITLES>  $title
     * @param  array<string, mixed>  $values
     */
    private function notifyLocation(
        StockTransfer $transfer,
        Store $location,
        string $title,
        StaffNotificationKind $kind,
        array $values,
        string $description,
    ): void {
        [$audience, $storeId] = $location->system_key === 'central-warehouse'
            ? ['admin', null]
            : ['store-manager', $location->id];
        $link = match ($location->system_key) {
            'central-warehouse' => '/admin/?page=stock-transfers',
            'online-store' => '/store/?page=online-transfers',
            default => '/store/?page=products&tab=transfers',
        }.'&transfer='.$transfer->id;

        SystemNotification::record($kind, ['title' => $title, 'reference' => $transfer->reference(), ...$values], [
            'audience' => $audience,
            'store_id' => $storeId,
            'type' => 'transfer',
            'link' => $link,
            'title' => self::NOTIFICATION_TITLES[$title].' '.$transfer->reference(),
            'description' => $description,
        ], replacing: ['audience', 'store_id', 'type', 'title']);
    }

    private function adminLocation(): Store
    {
        return Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
    }
}

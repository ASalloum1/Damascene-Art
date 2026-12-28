<?php

namespace App\Services\online;

use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\Store;
use App\Models\User;
use App\Services\messaging\FulfillmentStatusAnnouncer;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

/** What the hand-over of an order's pieces and the follow-up of the missing ones both do to the rows (ADR 0064). */
class OrderPieces
{
    public function __construct(private readonly FulfillmentStatusAnnouncer $statusAnnouncer) {}

    /**
     * Some pieces of a row go another way than the rest, so they get a row of their own. It keeps the order's day, by which
     * the stock log counts what left the place (DailyStockLogService). All of the pieces are the row itself.
     */
    public function splitOff(OrderItemAllocation $allocation, int $quantity): OrderItemAllocation
    {
        if ($quantity === $allocation->quantity) {
            return $allocation;
        }
        $part = $allocation->replicate()->setRelations([]);
        $part->forceFill(['quantity' => $quantity, 'created_at' => $allocation->created_at])->save();
        $allocation->update(['quantity' => $allocation->quantity - $quantity]);

        return $part;
    }

    /**
     * Pieces that were missing on the way are here now. The order takes them while it still waits for them.
     *
     * @return bool false when it no longer does: another source sent them, or the order was cancelled
     */
    public function receiveLate(OrderItemAllocation $missing, int $quantity, User $actor): bool
    {
        if ($missing->fulfillment_status !== 'shortage') {
            return false;
        }
        $arrived = $this->splitOff($missing, $quantity);
        $arrived->forceFill(['fulfillment_status' => 'received', 'received_by_user_id' => $actor->id, 'received_at' => now()])->save();
        $this->recordEvent($arrived, $actor, 'received');

        return true;
    }

    /**
     * The place found pieces that it had reported missing. While the order still waits for them they are its own again, to
     * be prepared like at first. The row keeps only what holds, so the report goes into its history.
     *
     * @return bool false when the order no longer waits: another source sends them, or it was cancelled
     */
    public function prepareAgain(OrderItemAllocation $missing, int $quantity, User $actor): bool
    {
        if ($missing->fulfillment_status !== 'shortage') {
            return false;
        }
        $found = $this->splitOff($missing, $quantity);
        $found->events()->make()->forceFill([
            'user_id' => $found->shortage_reported_by_user_id, 'event_type' => 'shortage', 'quantity' => $quantity, 'created_at' => $found->shortage_reported_at,
        ])->save();
        $this->recordEvent($found, $actor, 'found');
        $found->forceFill([
            'fulfillment_status' => 'reserved', 'shortage_reported_by_user_id' => null, 'shortage_reported_at' => null, 'shortage_note' => null,
        ])->save();

        return true;
    }

    /** @param  ?int  $quantity  all of the row's pieces when it is left out */
    public function recordEvent(OrderItemAllocation $allocation, User $actor, string $type, ?int $quantity = null, ?string $key = null): void
    {
        $allocation->events()->create([
            'user_id' => $actor->id, 'event_type' => $type, 'quantity' => $quantity ?? $allocation->quantity, 'idempotency_key' => $key,
        ]);
    }

    /** The warehouse has pieces back that an online order had used, so the online store may sell them again. */
    public function restoreWarehouseAllowance(?int $productId, int $storeId, int $quantity): void
    {
        if (! $productId || Store::query()->whereKey($storeId)->value('system_key') !== 'central-warehouse') {
            return;
        }

        $affected = OnlineWarehouseAllowance::query()
            ->where('product_id', $productId)
            ->where('consumed_quantity', '>=', $quantity)
            ->decrement('consumed_quantity', $quantity, ['updated_at' => now()]);
        if ($affected !== 1) {
            throw new HttpException(409, 'تعذّرت إعادة منحة المستودع للرصيد.');
        }
    }

    /** The open pages reload once the change is committed: nobody else can save while Reverb is asked (ADR 0054). */
    public function announceStatus(int $orderId): void
    {
        DB::afterCommit(fn () => $this->statusAnnouncer->announce($orderId, 'OrderPieces.announceStatus'));
    }
}

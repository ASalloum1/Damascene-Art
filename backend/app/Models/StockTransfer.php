<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class StockTransfer extends Model
{
    protected $fillable = [
        'from_store_id',
        'to_store_id',
        'product_id',
        'product_name',
        'product_image',
        'quantity',
        'received_quantity',
        'found_reported_quantity',
        'found_resolved_quantity',
        'lost_quantity',
        'status',
        'created_by_user_id',
        'shipped_by_user_id',
        'shipped_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'received_quantity' => 'integer',
            'found_reported_quantity' => 'integer',
            'found_resolved_quantity' => 'integer',
            'lost_quantity' => 'integer',
            'shipped_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    public function fromStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'from_store_id');
    }

    public function toStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'to_store_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    /** The restock request line this transfer fulfils, when an Admin allocated it. */
    public function restockAllocation(): HasOne
    {
        return $this->hasOne(RestockRequestAllocation::class, 'stock_transfer_id');
    }

    /** The missing pieces of an online order that this transfer follows up (ADR 0064). */
    public function orderPiece(): BelongsTo
    {
        return $this->belongsTo(OrderItemAllocation::class, 'order_item_allocation_id');
    }

    /** Its place could not find them, so nobody sent them: only what becomes of them is followed up (ADR 0064). */
    public function neverLeft(): bool
    {
        return $this->order_item_allocation_id !== null && $this->shipped_at === null;
    }

    /** The order has no other source for them yet, and was not cancelled. */
    public function orderWaits(): bool
    {
        return $this->orderPiece?->fulfillment_status === 'shortage';
    }

    public function shipper(): BelongsTo
    {
        return $this->belongsTo(User::class, 'shipped_by_user_id');
    }

    public function events(): HasMany
    {
        return $this->hasMany(StockTransferEvent::class)->orderBy('id');
    }

    public function reference(): string
    {
        return 'TR-'.str_pad((string) $this->getKey(), 4, '0', STR_PAD_LEFT);
    }

    public function outstandingQuantity(): int
    {
        // A cancelled transfer never left its sender, so nothing on it is outstanding.
        if ($this->status === 'cancelled') {
            return 0;
        }

        return max(0, (int) $this->quantity
            - (int) $this->received_quantity
            - (int) $this->found_resolved_quantity
            - (int) $this->lost_quantity);
    }

    /** What nobody has found or received yet. Of pieces that never left, nothing can arrive. */
    public function receivableQuantity(): int
    {
        $unresolvedFound = max(0, (int) $this->found_reported_quantity - (int) $this->found_resolved_quantity);

        return max(0, $this->outstandingQuantity() - $unresolvedFound);
    }
}

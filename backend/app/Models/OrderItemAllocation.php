<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class OrderItemAllocation extends Model
{
    protected $fillable = [
        'product_cart_id',
        'store_id',
        'quantity',
        'stock_type',
        'fulfillment_status',
        'handed_off_by_user_id',
        'received_by_user_id',
        'shortage_reported_by_user_id',
        'replaced_by_user_id',
        'replacement_for_allocation_id',
        'replaced_by_allocation_id',
        'shortage_note',
        'handed_off_at',
        'received_at',
        'shortage_reported_at',
        'replaced_at',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'handed_off_at' => 'datetime',
            'received_at' => 'datetime',
            'shortage_reported_at' => 'datetime',
            'replaced_at' => 'datetime',
        ];
    }

    public function productCart(): BelongsTo
    {
        return $this->belongsTo(ProductCart::class);
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function messages(): HasMany
    {
        return $this->hasMany(OrderFulfillmentMessage::class);
    }

    public function events(): HasMany
    {
        return $this->hasMany(OrderItemAllocationEvent::class)->orderBy('id');
    }

    /** The record on which these pieces are looked for (ADR 0064). Pieces that were found can be missing once more. */
    public function missingTransfer(): HasOne
    {
        return $this->hasOne(StockTransfer::class, 'order_item_allocation_id')->latestOfMany();
    }

    /** The place handed them over and the online store did not count them. Otherwise a shortage is the place's own report. */
    public function wentMissingOnTheWay(): bool
    {
        return $this->handed_off_at !== null && $this->shortage_reported_at !== null;
    }

    public function replacementFor(): BelongsTo
    {
        return $this->belongsTo(self::class, 'replacement_for_allocation_id');
    }

    public function replacedBy(): BelongsTo
    {
        return $this->belongsTo(self::class, 'replaced_by_allocation_id');
    }

    public function handedOffBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handed_off_by_user_id');
    }

    public function receivedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by_user_id');
    }

    public function shortageReportedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'shortage_reported_by_user_id');
    }

    /** The person who chose another source for this missing piece; `replacedBy` is that other piece. */
    public function replacementChosenBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'replaced_by_user_id');
    }
}

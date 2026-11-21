<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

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

    public function replacementFor(): BelongsTo
    {
        return $this->belongsTo(self::class, 'replacement_for_allocation_id');
    }

    public function replacedBy(): BelongsTo
    {
        return $this->belongsTo(self::class, 'replaced_by_allocation_id');
    }
}

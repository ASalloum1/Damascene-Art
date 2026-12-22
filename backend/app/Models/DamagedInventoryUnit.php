<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DamagedInventoryUnit extends Model
{
    protected $fillable = [
        'product_id',
        'product_cart_id',
        'customer_return_visit_item_id',
        'product_name',
        'product_image',
        'unit_amount',
        'classification_reason',
        'classified_by_user_id',
        'classified_store_id',
        'current_store_id',
        'status',
        'repair_received_by_user_id',
        'repair_received_store_id',
        'repair_received_at',
        'repair_note',
        'released_to_stock_at',
        'order_refusal_unit_id',
    ];

    protected function casts(): array
    {
        return [
            'unit_amount' => 'decimal:2',
            'repair_received_at' => 'datetime',
            'released_to_stock_at' => 'datetime',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function classifiedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'classified_by_user_id');
    }

    public function classifiedStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'classified_store_id');
    }

    public function currentStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'current_store_id');
    }

    public function repairReceivedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'repair_received_by_user_id');
    }

    public function repairReceivedStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'repair_received_store_id');
    }

    public function returnVisitItem(): BelongsTo
    {
        return $this->belongsTo(CustomerReturnVisitItem::class, 'customer_return_visit_item_id');
    }
}

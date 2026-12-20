<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class CustomerReturnVisitItem extends Model
{
    protected $fillable = [
        'customer_return_visit_id',
        'product_cart_id',
        'unit_ordinal',
        'customer_return_request_item_id',
        'fulfills_visit_item_id',
        'product_snapshot',
        'gross_unit_amount',
        'refundable_amount',
        'refund_amount',
        'decision',
        'reason',
        'note',
        'promise_resolution',
        'promise_resolution_note',
        'promise_resolved_by_user_id',
        'promise_resolved_at',
        'fulfilled_by_visit_item_id',
    ];

    protected function casts(): array
    {
        return [
            'product_snapshot' => 'array',
            'gross_unit_amount' => 'decimal:2',
            'refundable_amount' => 'decimal:2',
            'refund_amount' => 'decimal:2',
            'promise_resolved_at' => 'datetime',
        ];
    }

    public function visit(): BelongsTo
    {
        return $this->belongsTo(CustomerReturnVisit::class, 'customer_return_visit_id');
    }

    public function productCart(): BelongsTo
    {
        return $this->belongsTo(ProductCart::class);
    }

    public function returnRequestItem(): BelongsTo
    {
        return $this->belongsTo(CustomerReturnRequestItem::class, 'customer_return_request_item_id');
    }

    public function fulfillsPromise(): BelongsTo
    {
        return $this->belongsTo(self::class, 'fulfills_visit_item_id');
    }

    public function fulfilledBy(): HasOne
    {
        return $this->hasOne(self::class, 'fulfills_visit_item_id');
    }

    public function acceptance(): HasOne
    {
        return $this->hasOne(CustomerReturnUnitAcceptance::class);
    }
}

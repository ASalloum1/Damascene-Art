<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CustomerReturnUnitAcceptance extends Model
{
    protected $fillable = [
        'product_cart_id',
        'unit_ordinal',
        'customer_return_visit_item_id',
        'store_id',
        'decision',
        'refundable_amount',
        'accepted_at',
    ];

    protected function casts(): array
    {
        return [
            'refundable_amount' => 'decimal:2',
            'accepted_at' => 'datetime',
        ];
    }

    public function productCart(): BelongsTo
    {
        return $this->belongsTo(ProductCart::class);
    }

    public function visitItem(): BelongsTo
    {
        return $this->belongsTo(CustomerReturnVisitItem::class, 'customer_return_visit_item_id');
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One purchased unit of a refused parcel and what its receiver found (#302, ADR 0011 unit identity). */
class OrderRefusalUnit extends Model
{
    public const CONDITIONS = ['intact', 'damaged', 'missing'];

    protected $fillable = [
        'order_refusal_id',
        'product_cart_id',
        'unit_ordinal',
        'condition',
        'note',
    ];

    protected $casts = [
        'unit_ordinal' => 'integer',
    ];

    public function refusal(): BelongsTo
    {
        return $this->belongsTo(OrderRefusal::class, 'order_refusal_id');
    }

    public function productCart(): BelongsTo
    {
        return $this->belongsTo(ProductCart::class);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One product line of a special order: a catalog product, or «أخرى» (no product)
 * with the customer's description, and a quantity. `product_name` keeps the
 * product's name at sending time, so a later deleted product still reads.
 */
class SpecialOrderLine extends Model
{
    protected $fillable = [
        'special_order_id',
        'position',
        'product_id',
        'product_name',
        'quantity',
        'description',
    ];

    protected $casts = [
        'position' => 'integer',
        'quantity' => 'integer',
    ];

    public function specialOrder(): BelongsTo
    {
        return $this->belongsTo(SpecialOrder::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}

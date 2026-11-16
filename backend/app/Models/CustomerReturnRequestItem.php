<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CustomerReturnRequestItem extends Model
{
    protected $fillable = [
        'customer_return_request_id',
        'product_cart_id',
        'unit_ordinal',
        'reason',
        'note',
        'status',
    ];

    public function returnRequest(): BelongsTo
    {
        return $this->belongsTo(CustomerReturnRequest::class, 'customer_return_request_id');
    }

    public function productCart(): BelongsTo
    {
        return $this->belongsTo(ProductCart::class);
    }
}

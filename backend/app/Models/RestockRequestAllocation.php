<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RestockRequestAllocation extends Model
{
    protected $fillable = [
        'product_request_id',
        'stock_transfer_id',
        'source_store_id',
        'created_by_user_id',
        'quantity',
        'idempotency_key',
    ];

    protected function casts(): array
    {
        return ['quantity' => 'integer'];
    }

    public function requestLine(): BelongsTo
    {
        return $this->belongsTo(ProductRequest::class, 'product_request_id');
    }

    public function transfer(): BelongsTo
    {
        return $this->belongsTo(StockTransfer::class, 'stock_transfer_id');
    }

    public function source(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'source_store_id');
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }
}

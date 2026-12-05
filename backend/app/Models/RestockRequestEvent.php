<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RestockRequestEvent extends Model
{
    protected $fillable = [
        'product_request_id',
        'actor_user_id',
        'allocation_id',
        'actor_name',
        'action',
        'reason',
        'idempotency_key',
    ];

    public function requestLine(): BelongsTo
    {
        return $this->belongsTo(ProductRequest::class, 'product_request_id');
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_user_id');
    }

    public function allocation(): BelongsTo
    {
        return $this->belongsTo(RestockRequestAllocation::class, 'allocation_id');
    }
}

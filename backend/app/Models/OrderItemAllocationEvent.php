<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One step of an order's pieces: `handed_off`, `handoff_undone`, `shortage`, `found`, `received` or `missing`, by whom and how many. */
class OrderItemAllocationEvent extends Model
{
    protected $fillable = [
        'order_item_allocation_id',
        'user_id',
        'event_type',
        'quantity',
        'idempotency_key',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
        ];
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}

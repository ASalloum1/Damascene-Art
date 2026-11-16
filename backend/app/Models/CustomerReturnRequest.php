<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CustomerReturnRequest extends Model
{
    protected $fillable = [
        'cart_id',
        'customer_id',
        'reference_code',
        'status',
        'submitted_at',
        'closed_at',
        'closed_by_user_id',
    ];

    protected function casts(): array
    {
        return ['submitted_at' => 'datetime', 'closed_at' => 'datetime'];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Cart::class, 'cart_id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(CustomerReturnRequestItem::class);
    }
}

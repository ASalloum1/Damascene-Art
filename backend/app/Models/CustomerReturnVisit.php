<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CustomerReturnVisit extends Model
{
    protected $fillable = [
        'cart_id',
        'store_id',
        'customer_return_request_id',
        'status',
        'merchandise_due_amount',
        'shipping_due_amount',
        'due_amount',
        'actual_paid',
        'shipping_claimed_at',
        'created_by_user_id',
        'confirmed_by_user_id',
        'confirmed_at',
    ];

    protected function casts(): array
    {
        return [
            'merchandise_due_amount' => 'decimal:2',
            'shipping_due_amount' => 'decimal:2',
            'due_amount' => 'decimal:2',
            'actual_paid' => 'decimal:2',
            'shipping_claimed_at' => 'datetime',
            'confirmed_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Cart::class, 'cart_id');
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function returnRequest(): BelongsTo
    {
        return $this->belongsTo(CustomerReturnRequest::class, 'customer_return_request_id');
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    public function confirmedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'confirmed_by_user_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(CustomerReturnVisitItem::class);
    }
}

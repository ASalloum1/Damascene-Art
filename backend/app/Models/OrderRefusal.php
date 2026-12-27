<?php

namespace App\Models;

use App\Support\Money;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/** A shipped order the customer refused at the door (#297): one per order. */
class OrderRefusal extends Model
{
    public const COURIER_PAID_MAX = Money::MAX;

    public const REASONS = ['defect', 'no_defect'];

    protected $fillable = [
        'cart_id',
        'reason',
        'note',
        'destination_store_id',
        'refused_by_user_id',
        'refused_at',
        'received_by_user_id',
        'received_at',
    ];

    protected $casts = [
        'refused_at' => 'datetime',
        'received_at' => 'datetime',
    ];

    public function cart(): BelongsTo
    {
        return $this->belongsTo(Cart::class);
    }

    public function courierExpense(): HasOne
    {
        return $this->hasOne(StoreExpense::class, 'cart_id', 'cart_id')->active()->where('category', 'transport');
    }

    public function courierPaid(): ?string
    {
        if (! $this->courier_payment_recorded) {
            return null;
        }

        $expense = $this->courierExpense;
        if (! $expense) {
            return '0.00';
        }

        return $expense->store_id === $this->destination_store_id ? $expense->amount : null;
    }

    public function destinationStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'destination_store_id');
    }

    public function refusedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'refused_by_user_id');
    }

    public function receivedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by_user_id');
    }

    /** The inspected units, written once at receipt (#302). */
    public function units(): HasMany
    {
        return $this->hasMany(OrderRefusalUnit::class)->orderBy('product_cart_id')->orderBy('unit_ordinal');
    }
}

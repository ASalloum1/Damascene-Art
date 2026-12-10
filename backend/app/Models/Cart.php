<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Cart extends Model
{
    use HasFactory;

    protected $fillable = [
        'customer_id',
        'status',
        'order_number',
        'payment_method',
        'placed_at',
        'feedback',
        'rate',
        'note',
        'secondary_phone',
        'coupon_name',
        'total_price_after_coupon',
        'total_price_before_coupon',
        'last_items_changed_at',
        'pricing_revision',
        'shipped_by_user_id',
        'cancelled_by_user_id',
        'shipped_at',
        'cancelled_at',
    ];

    protected $casts = [
        'placed_at' => 'datetime',
        'last_items_changed_at' => 'datetime',
        'pricing_revision' => 'integer',
        'shipped_at' => 'datetime',
        'cancelled_at' => 'datetime',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function productCarts(): HasMany
    {
        return $this->hasMany(ProductCart::class);
    }

    public function shipping(): HasOne
    {
        return $this->hasOne(Shipping::class);
    }

    /** The customer's rating of the store for this order (ADR 0031). */
    public function storeReview(): HasOne
    {
        return $this->hasOne(RateFeedback::class);
    }
}

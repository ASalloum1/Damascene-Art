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
    ];

    protected $casts = [
        'placed_at' => 'datetime',
        'last_items_changed_at' => 'datetime',
        'pricing_revision' => 'integer',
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
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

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
    ];

    protected $casts = [
        'placed_at' => 'datetime',
    ];

    public function customer(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function productCarts(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(ProductCart::class);
    }

    public function shipping(): \Illuminate\Database\Eloquent\Relations\HasOne
    {
        return $this->hasOne(Shipping::class);
    }
}

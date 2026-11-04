<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Customer extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
    ];

    public function user(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function addresses(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(Address::class);
    }

    public function carts(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(Cart::class);
    }

    public function rateFeedbacks(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(RateFeedback::class);
    }

    public function specialOrders(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(SpecialOrder::class);
    }

    public function contactUsMessages(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(ContactUs::class);
    }

    public function wishLists(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(WishList::class);
    }

    public function specialCoupons(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(SpecialCoupon::class);
    }
}

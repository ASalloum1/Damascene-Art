<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Customer extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function addresses(): HasMany
    {
        return $this->hasMany(Address::class);
    }

    public function carts(): HasMany
    {
        return $this->hasMany(Cart::class);
    }

    public function rateFeedbacks(): HasMany
    {
        return $this->hasMany(RateFeedback::class);
    }

    public function specialOrders(): HasMany
    {
        return $this->hasMany(SpecialOrder::class);
    }

    public function contactUsMessages(): HasMany
    {
        return $this->hasMany(ContactUs::class);
    }

    public function wishLists(): HasMany
    {
        return $this->hasMany(WishList::class);
    }

    public function specialCoupons(): HasMany
    {
        return $this->hasMany(SpecialCoupon::class);
    }
}

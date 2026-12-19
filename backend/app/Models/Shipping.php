<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Shipping extends Model
{
    use HasFactory;

    // Same USD capacity as the original checkout fee.
    public const PRICE_PRECISION = 12;

    public const MAX_AGREED_SHIPPING_PRICE = (10 ** self::PRICE_PRECISION - 1) / 100;

    protected $fillable = [
        'cart_id',
        'recipient_name',
        'recipient_phone',
        'country',
        'street',
        'city',
        'zip_code',
        'shipping_type',
        'wrapping_type',
        'shipping_fee',
        'agreed_shipping_price',
    ];

    public function cart(): BelongsTo
    {
        return $this->belongsTo(Cart::class);
    }
}

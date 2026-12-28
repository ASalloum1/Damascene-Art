<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class InStoreSale extends Model
{
    protected $fillable = [
        'store_id',
        'confirmed_by_user_id',
        'confirmation_key',
        'request_fingerprint',
        'coupon_id',
        'coupon_code',
        'coupon_discount',
        'subtotal',
        'total',
        'confirmed_at',
    ];

    protected function casts(): array
    {
        return [
            'coupon_discount' => 'decimal:2',
            'subtotal' => 'decimal:2',
            'total' => 'decimal:2',
            'confirmed_at' => 'datetime',
        ];
    }

    public function invoiceNumber(): string
    {
        return self::numberOf($this->id);
    }

    /** The one number of a sale, for a record that holds only its id. */
    public static function numberOf(int $id): string
    {
        return 'POS-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT);
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function confirmedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'confirmed_by_user_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(InStoreSaleItem::class);
    }
}

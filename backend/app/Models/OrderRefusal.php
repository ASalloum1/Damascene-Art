<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A shipped order the customer refused at the door (#297): one per order. */
class OrderRefusal extends Model
{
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

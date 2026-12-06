<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TreasuryCashCount extends Model
{
    protected $fillable = [
        'store_id',
        'actual_amount',
        'calculated_amount',
        'variance_amount',
        'counted_by_user_id',
        'counted_at',
        'idempotency_key',
        'request_fingerprint',
    ];

    protected function casts(): array
    {
        return [
            'actual_amount' => 'decimal:2',
            'calculated_amount' => 'decimal:2',
            'variance_amount' => 'decimal:2',
            'counted_at' => 'datetime',
        ];
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function countedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'counted_by_user_id');
    }

    public function varianceAdjustments(): HasMany
    {
        return $this->hasMany(TreasuryVarianceAdjustment::class, 'treasury_cash_count_id');
    }
}

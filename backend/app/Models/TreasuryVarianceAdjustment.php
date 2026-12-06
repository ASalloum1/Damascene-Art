<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TreasuryVarianceAdjustment extends Model
{
    protected $fillable = [
        'store_id',
        'treasury_cash_count_id',
        'adjusted_by_user_id',
        'reference',
        'variance_amount',
        'expected_balance',
        'site_balance_before',
        'site_balance_after',
        'idempotency_key',
        'request_fingerprint',
        'reason',
        'posted_at',
    ];

    protected function casts(): array
    {
        return [
            'variance_amount' => 'decimal:2',
            'expected_balance' => 'decimal:2',
            'site_balance_before' => 'decimal:2',
            'site_balance_after' => 'decimal:2',
            'posted_at' => 'datetime',
        ];
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function cashCount(): BelongsTo
    {
        return $this->belongsTo(TreasuryCashCount::class, 'treasury_cash_count_id');
    }

    public function adjustedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'adjusted_by_user_id');
    }
}

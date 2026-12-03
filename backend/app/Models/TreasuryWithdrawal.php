<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TreasuryWithdrawal extends Model
{
    protected $fillable = [
        'source_store_id',
        'management_treasury_id',
        'withdrawn_by_user_id',
        'treasury_cash_count_id',
        'reference',
        'mode',
        'amount',
        'expected_balance',
        'source_balance_before',
        'source_balance_after',
        'management_balance_before',
        'management_balance_after',
        'idempotency_key',
        'request_fingerprint',
        'note',
        'posted_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'expected_balance' => 'decimal:2',
            'source_balance_before' => 'decimal:2',
            'source_balance_after' => 'decimal:2',
            'management_balance_before' => 'decimal:2',
            'management_balance_after' => 'decimal:2',
            'posted_at' => 'datetime',
        ];
    }

    public function sourceStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'source_store_id');
    }

    public function managementTreasury(): BelongsTo
    {
        return $this->belongsTo(ManagementTreasury::class);
    }

    public function withdrawnBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'withdrawn_by_user_id');
    }

    public function cashCount(): BelongsTo
    {
        return $this->belongsTo(TreasuryCashCount::class, 'treasury_cash_count_id');
    }

    public function movements(): HasMany
    {
        return $this->hasMany(TreasuryMovement::class, 'source_id')
            ->where('source_type', 'treasury_withdrawal');
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TreasuryMovementReversal extends Model
{
    protected $fillable = [
        'treasury_movement_id',
        'original_source_type',
        'original_source_id',
        'original_movement_type',
        'original_reference',
        'store_id',
        'management_treasury_id',
        'reversed_by_user_id',
        'reference',
        'store_expected_balance',
        'management_expected_balance',
        'store_balance_before',
        'store_balance_after',
        'management_balance_before',
        'management_balance_after',
        'store_signed_amount',
        'management_signed_amount',
        'idempotency_key',
        'request_fingerprint',
        'reason',
        'posted_at',
    ];

    protected function casts(): array
    {
        return [
            'store_expected_balance' => 'decimal:2',
            'management_expected_balance' => 'decimal:2',
            'store_balance_before' => 'decimal:2',
            'store_balance_after' => 'decimal:2',
            'management_balance_before' => 'decimal:2',
            'management_balance_after' => 'decimal:2',
            'store_signed_amount' => 'decimal:2',
            'management_signed_amount' => 'decimal:2',
            'posted_at' => 'datetime',
        ];
    }

    public function originalMovement(): BelongsTo
    {
        return $this->belongsTo(TreasuryMovement::class, 'treasury_movement_id');
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function managementTreasury(): BelongsTo
    {
        return $this->belongsTo(ManagementTreasury::class);
    }

    public function reversedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reversed_by_user_id');
    }
}

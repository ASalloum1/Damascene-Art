<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BranchSettlementEvent extends Model
{
    protected $fillable = [
        'branch_settlement_id',
        'event_type',
        'amount',
        'recorded_by_user_id',
        'actual_recipient_user_id',
        'received_at_store_id',
        'reason',
        'idempotency_key',
        'request_fingerprint',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
        ];
    }

    public function settlement(): BelongsTo
    {
        return $this->belongsTo(BranchSettlement::class, 'branch_settlement_id');
    }

    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }

    public function actualRecipient(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actual_recipient_user_id');
    }

    public function receivedAtStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'received_at_store_id');
    }
}

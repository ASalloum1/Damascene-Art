<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TreasuryFunding extends Model
{
    protected $fillable = [
        'management_treasury_id',
        'destination_store_id',
        'funded_by_user_id',
        'reference',
        'amount',
        'management_expected_balance',
        'store_expected_balance',
        'management_balance_before',
        'management_balance_after',
        'store_balance_before',
        'store_balance_after',
        'idempotency_key',
        'request_fingerprint',
        'note',
        'posted_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'management_expected_balance' => 'decimal:2',
            'store_expected_balance' => 'decimal:2',
            'management_balance_before' => 'decimal:2',
            'management_balance_after' => 'decimal:2',
            'store_balance_before' => 'decimal:2',
            'store_balance_after' => 'decimal:2',
            'posted_at' => 'datetime',
        ];
    }

    public function managementTreasury(): BelongsTo
    {
        return $this->belongsTo(ManagementTreasury::class);
    }

    public function destinationStore(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'destination_store_id');
    }

    public function fundedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'funded_by_user_id');
    }

    public function movements(): HasMany
    {
        return $this->hasMany(TreasuryMovement::class, 'source_id')
            ->where('source_type', 'site_cash_funding');
    }
}

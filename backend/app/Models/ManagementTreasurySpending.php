<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ManagementTreasurySpending extends Model
{
    protected $fillable = [
        'management_treasury_id',
        'spent_by_user_id',
        'reference',
        'category',
        'amount',
        'expected_balance',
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
            'management_balance_before' => 'decimal:2',
            'management_balance_after' => 'decimal:2',
            'posted_at' => 'datetime',
        ];
    }

    public function managementTreasury(): BelongsTo
    {
        return $this->belongsTo(ManagementTreasury::class);
    }

    public function spentBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'spent_by_user_id');
    }

    public function movements(): HasMany
    {
        return $this->hasMany(TreasuryMovement::class, 'source_id')
            ->where('source_type', 'management_treasury_spending');
    }
}

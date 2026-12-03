<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TreasuryMovement extends Model
{
    protected $fillable = [
        'store_id',
        'management_treasury_id',
        'movement_type',
        'source_type',
        'source_id',
        'signed_amount',
        'recorded_by_user_id',
        'posted_at',
    ];

    protected function casts(): array
    {
        return [
            'signed_amount' => 'decimal:2',
            'posted_at' => 'datetime',
        ];
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }

    public function managementTreasury(): BelongsTo
    {
        return $this->belongsTo(ManagementTreasury::class);
    }
}

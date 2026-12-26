<?php

namespace App\Http\Resources\Expenses;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryMovement;
use Illuminate\Http\Request;

/** @mixin TreasuryMovement */
class ExpenseMovementResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'store_id' => $this->store_id,
            'movement_type' => $this->movement_type,
            'source_type' => $this->source_type,
            'source_id' => $this->source_id,
            'signed_amount' => (float) $this->signed_amount,
            'recorded_by_user_id' => $this->recorded_by_user_id,
            'posted_at' => $this->posted_at?->toIso8601String(),
        ];
    }
}

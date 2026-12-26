<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryVarianceAdjustment;
use App\Support\Money;
use Illuminate\Http\Request;

/**
 * The adjustment that closes the difference of a count, until a reversal takes it back.
 *
 * @mixin TreasuryVarianceAdjustment
 */
class ActiveVarianceAdjustmentResource extends ApiResource
{
    public function __construct(
        TreasuryVarianceAdjustment $adjustment,
        private readonly ?int $movementId,
    ) {
        parent::__construct($adjustment);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'movement_id' => $this->movementId,
            'variance_amount' => Money::text(Money::cents($this->variance_amount)),
            'reason' => $this->reason,
            'posted_at' => $this->posted_at?->toIso8601String(),
        ];
    }
}

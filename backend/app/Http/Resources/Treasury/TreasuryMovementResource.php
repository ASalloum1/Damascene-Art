<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\StoreExpenseCorrection;
use App\Models\TreasuryMovement;
use App\Models\TreasuryMovementReversal;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin TreasuryMovement */
class TreasuryMovementResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $signedCents = Money::cents($this->signed_amount);
        $reference = null;
        $originalReference = null;
        $reason = null;
        $reversedBy = null;
        if ($this->movement_type === 'store_expense_reversal') {
            $reason = StoreExpenseCorrection::where('store_expense_id', $this->source_id)
                ->where('amount_after', 0)->value('reason');
        } elseif ($this->source_type === 'treasury_movement_reversal') {
            $reversal = TreasuryMovementReversal::query()->find($this->source_id);
            $reference = $reversal?->reference;
            $originalReference = $reversal?->original_reference;
            $reason = $reversal?->reason;
        } else {
            $reversedBy = TreasuryMovementReversal::query()
                ->where('original_source_type', $this->source_type)
                ->where('original_source_id', $this->source_id)->value('reference');
        }

        return [
            'id' => $this->id,
            'type' => $this->movement_type,
            'source_type' => $this->source_type,
            'source_id' => $this->source_id,
            'reference' => $reference,
            'original_reference' => $originalReference,
            /** @var string|null */
            'reversed_by' => $reversedBy,
            /** @var string|null */
            'reason' => $reason,
            'signed_amount' => Money::text($signedCents),
            'direction' => $signedCents >= 0 ? 'incoming' : 'outgoing',
            'amount' => Money::text(abs($signedCents)),
            'posted_at' => $this->posted_at?->toIso8601String(),
            'recorded_by' => ApiPresenter::fullName($this->recordedBy?->first_name, $this->recordedBy?->last_name),
        ];
    }
}

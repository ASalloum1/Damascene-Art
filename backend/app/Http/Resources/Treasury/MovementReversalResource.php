<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryMovementReversal;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin TreasuryMovementReversal */
class MovementReversalResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'original_movement_id' => $this->treasury_movement_id,
            'original_type' => $this->original_source_type,
            'original_reference' => $this->original_reference,
            'store' => $this->store ? CashSiteResource::make($this->store)->resolve() : null,
            'store_signed_amount' => $this->store_signed_amount === null ? null : Money::text(Money::cents($this->store_signed_amount)),
            'store_expected_balance' => $this->store_expected_balance === null ? null : Money::text(Money::cents($this->store_expected_balance)),
            'store_balance_before' => $this->store_balance_before === null ? null : Money::text(Money::cents($this->store_balance_before)),
            'store_balance_after' => $this->store_balance_after === null ? null : Money::text(Money::cents($this->store_balance_after)),
            'management_signed_amount' => $this->management_signed_amount === null ? null : Money::text(Money::cents($this->management_signed_amount)),
            'management_expected_balance' => $this->management_expected_balance === null ? null : Money::text(Money::cents($this->management_expected_balance)),
            'management_balance_before' => $this->management_balance_before === null ? null : Money::text(Money::cents($this->management_balance_before)),
            'management_balance_after' => $this->management_balance_after === null ? null : Money::text(Money::cents($this->management_balance_after)),
            'reason' => $this->reason,
            'recorded_by' => ApiPresenter::fullName($this->reversedBy?->first_name, $this->reversedBy?->last_name),
            'posted_at' => $this->posted_at?->toIso8601String(),
        ];
    }
}

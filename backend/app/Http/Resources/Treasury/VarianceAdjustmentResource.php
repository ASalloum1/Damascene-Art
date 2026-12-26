<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryVarianceAdjustment;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin TreasuryVarianceAdjustment */
class VarianceAdjustmentResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'count' => $this->cashCount ? CashCountResource::make($this->cashCount)->resolve() : null,
            'site' => $this->store ? CashSiteResource::make($this->store)->resolve() : null,
            'variance_amount' => Money::text(Money::cents($this->variance_amount)),
            'expected_balance' => Money::text(Money::cents($this->expected_balance)),
            'site_balance_before' => Money::text(Money::cents($this->site_balance_before)),
            'site_balance_after' => Money::text(Money::cents($this->site_balance_after)),
            'reason' => $this->reason,
            'recorded_by' => ApiPresenter::fullName($this->adjustedBy?->first_name, $this->adjustedBy?->last_name),
            'posted_at' => $this->posted_at?->toIso8601String(),
        ];
    }
}

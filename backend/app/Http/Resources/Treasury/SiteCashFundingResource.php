<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryFunding;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin TreasuryFunding */
class SiteCashFundingResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'amount' => Money::textOf($this->amount),
            'destination_store' => $this->destinationStore ? CashSiteResource::make($this->destinationStore)->resolve() : null,
            'management_expected_balance' => Money::textOf($this->management_expected_balance),
            'store_expected_balance' => Money::textOf($this->store_expected_balance),
            'management_balance_before' => Money::textOf($this->management_balance_before),
            'management_balance_after' => Money::textOf($this->management_balance_after),
            'store_balance_before' => Money::textOf($this->store_balance_before),
            'store_balance_after' => Money::textOf($this->store_balance_after),
            'funded_by' => ApiPresenter::fullName($this->fundedBy?->first_name, $this->fundedBy?->last_name),
            'note' => $this->note,
            'posted_at' => $this->posted_at?->toIso8601String(),
        ];
    }
}

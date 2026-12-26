<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryWithdrawal;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin TreasuryWithdrawal */
class TreasuryWithdrawalResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'mode' => $this->mode,
            'amount' => Money::text(Money::cents($this->amount)),
            'source_store' => $this->sourceStore ? CashSiteResource::make($this->sourceStore)->resolve() : null,
            'management_treasury' => $this->managementTreasury ? [
                'id' => $this->management_treasury_id,
                'name' => $this->managementTreasury->name,
            ] : null,
            'source_balance_before' => Money::text(Money::cents($this->source_balance_before)),
            'source_balance_after' => Money::text(Money::cents($this->source_balance_after)),
            'management_balance_before' => Money::text(Money::cents($this->management_balance_before)),
            'management_balance_after' => Money::text(Money::cents($this->management_balance_after)),
            'withdrawn_by' => ApiPresenter::fullName($this->withdrawnBy?->first_name, $this->withdrawnBy?->last_name),
            'note' => $this->note,
            'posted_at' => $this->posted_at?->toIso8601String(),
            'count' => $this->cashCount ? CashCountResource::make($this->cashCount)->resolve() : null,
        ];
    }
}

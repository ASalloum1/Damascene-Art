<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\ManagementTreasurySpending;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin ManagementTreasurySpending */
class ManagementSpendingResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'category' => $this->category,
            'amount' => Money::text(Money::cents($this->amount)),
            'expected_balance' => Money::text(Money::cents($this->expected_balance)),
            'management_balance_before' => Money::text(Money::cents($this->management_balance_before)),
            'management_balance_after' => Money::text(Money::cents($this->management_balance_after)),
            'spent_by' => ApiPresenter::fullName($this->spentBy?->first_name, $this->spentBy?->last_name),
            'note' => $this->note,
            'posted_at' => $this->posted_at?->toIso8601String(),
        ];
    }
}

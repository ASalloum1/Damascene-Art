<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\TreasuryCashCount;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin TreasuryCashCount */
class CashCountResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'store' => ApiPresenter::storeRef($this->store),
            'actual_amount' => Money::text(Money::cents($this->actual_amount)),
            'calculated_amount' => Money::text(Money::cents($this->calculated_amount)),
            'variance_amount' => Money::text(Money::cents($this->variance_amount)),
            'counted_at' => $this->counted_at?->toIso8601String(),
            'business_date' => BusinessDay::containing($this->counted_at)->date(),
            'counted_by' => ApiPresenter::fullName($this->countedBy?->first_name, $this->countedBy?->last_name),
        ];
    }
}

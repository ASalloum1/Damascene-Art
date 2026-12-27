<?php

namespace App\Http\Resources\Settlements;

use App\Http\Resources\ApiResource;
use App\Models\BranchSettlementEvent;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin BranchSettlementEvent */
class SettlementEventResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $this->loadMissing(['recordedBy:id,first_name,last_name', 'actualRecipient:id,first_name,last_name', 'receivedAtStore:id,name']);

        return [
            'id' => $this->id,
            'type' => $this->event_type,
            'amount' => Money::dollars(Money::nearestCents($this->amount)),
            'recorded_by' => ApiPresenter::fullName($this->recordedBy?->first_name, $this->recordedBy?->last_name),
            'actual_recipient' => ApiPresenter::fullName($this->actualRecipient?->first_name, $this->actualRecipient?->last_name),
            'received_at_store' => $this->receivedAtStore ? SettlementStoreResource::make($this->receivedAtStore)->resolve() : null,
            'reason' => $this->reason,
            'at' => $this->created_at?->toIso8601String(),
        ];
    }
}

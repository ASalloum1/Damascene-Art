<?php

namespace App\Http\Resources\Settlements;

use App\Http\Resources\ApiResource;
use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin BranchSettlement */
class SettlementResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $this->loadMissing([
            'branchStore:id,name',
            'onlineStore:id,name',
            'sender:id,first_name,last_name',
            'events.recordedBy:id,first_name,last_name',
            'events.actualRecipient:id,first_name,last_name',
            'events.receivedAtStore:id,name',
        ]);
        $balances = $this->balances();
        $sentCents = Money::nearestCents($this->sent_amount);
        $status = $balances['outstanding_cents'] === 0
            ? ($balances['released_cents'] > 0 ? 'resolved' : 'received')
            : ($this->events->contains('event_type', 'receipt') ? 'shortage' : 'in_transit');

        return [
            'id' => $this->id,
            'reference' => $this->reference(),
            'branch' => SettlementStoreResource::make($this->branchStore)->resolve(),
            'online_store' => SettlementStoreResource::make($this->onlineStore)->resolve(),
            'sent_amount' => Money::dollars($sentCents),
            'received_amount' => Money::dollars($balances['received_cents']),
            'released_amount' => Money::dollars($balances['released_cents']),
            'outstanding_amount' => Money::dollars($balances['outstanding_cents']),
            'status' => $status,
            'sent_by' => ApiPresenter::fullName($this->sender?->first_name, $this->sender?->last_name),
            'sent_at' => $this->sent_at?->toIso8601String(),
            'events' => $this->events->map(fn (BranchSettlementEvent $event): array => SettlementEventResource::make($event)->resolve())->all(),
        ];
    }
}

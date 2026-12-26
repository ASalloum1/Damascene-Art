<?php

namespace App\Http\Resources\Inventory;

use App\Http\Resources\ApiResource;
use App\Models\StockTransferEvent;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin StockTransferEvent */
class StockTransferEventResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'type' => $this->event_type,
            'quantity' => $this->quantity,
            'reason' => $this->reason,
            'actor_name' => ApiPresenter::fullName($this->actor?->first_name, $this->actor?->last_name),
            'at' => $this->created_at?->toIso8601String(),
        ];
    }
}

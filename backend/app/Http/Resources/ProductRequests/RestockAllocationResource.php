<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Models\RestockRequestAllocation;
use App\Models\StockTransferEvent;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * What one source sent for a line of a restock request.
 *
 * @mixin RestockRequestAllocation
 */
class RestockAllocationResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'quantity' => (int) $this->quantity,
            'source' => ['id' => (int) $this->source_store_id, 'name' => $this->source->name],
            'transfer' => [
                ...RestockTransferResource::make($this->transfer)->resolve(),
                'events' => $this->transfer->events->map(fn (StockTransferEvent $event): array => [
                    'type' => $event->event_type,
                    'quantity' => $event->quantity,
                    'reason' => $event->reason,
                    'actor_name' => ApiPresenter::fullName($event->actor?->first_name, $event->actor?->last_name),
                    'at' => $event->created_at?->toIso8601String(),
                ])->values()->all(),
            ],
        ];
    }
}

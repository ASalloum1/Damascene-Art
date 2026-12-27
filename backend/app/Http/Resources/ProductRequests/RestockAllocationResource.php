<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Inventory\StockTransferEventResource;
use App\Http\Resources\Stores\StoreRefResource;
use App\Models\RestockRequestAllocation;
use App\Models\StockTransferEvent;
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
            'source' => StoreRefResource::make($this->source)->resolve(),
            'transfer' => [
                ...RestockTransferResource::make($this->transfer)->resolve(),
                'events' => $this->transfer->events->map(fn (StockTransferEvent $event): array => StockTransferEventResource::make($event)->resolve())->values()->all(),
            ],
        ];
    }
}

<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Models\RestockRequestAllocation;
use Illuminate\Http\Request;

/** @mixin RestockRequestAllocation */
class RestockAllocationReceiptResource extends ApiResource
{
    /** @param bool $replayed whether this answers a request that was already done */
    public function __construct(RestockRequestAllocation $allocation, private readonly bool $replayed)
    {
        parent::__construct($allocation);
    }

    public function toArray(Request $request): array
    {
        $this->loadMissing(['source', 'transfer']);

        return [
            'id' => (int) $this->id,
            'quantity' => (int) $this->quantity,
            'source' => ['id' => (int) $this->source_store_id, 'name' => $this->source->name],
            'transfer' => RestockTransferResource::make($this->transfer)->resolve(),
            'replayed' => $this->replayed,
        ];
    }
}

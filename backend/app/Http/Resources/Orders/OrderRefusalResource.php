<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\OrderRefusal;
use App\Services\online\OrderRefusalService;
use App\Services\online\RefusedParcelService;
use Illuminate\Http\Request;

/** @mixin OrderRefusal */
class OrderRefusalResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reason' => $this->reason,
            'note' => $this->note,
            'destination' => [
                'store_id' => (int) $this->destination_store_id,
                /** @var string|null */
                'name' => $this->destinationStore?->name,
                /** @var string|null */
                'kind' => $this->destinationStore?->kind,
            ],
            'refused_at' => $this->refused_at,
            'refused_by' => OrderRefusalService::person($this->refusedBy),
            'received_at' => $this->received_at,
            'received_by' => OrderRefusalService::person($this->receivedBy),
            'units' => RefusedParcelService::units($this->resource),
        ];
    }
}

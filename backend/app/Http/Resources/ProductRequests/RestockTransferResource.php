<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Models\StockTransfer;
use Illuminate\Http\Request;

/** @mixin StockTransfer */
class RestockTransferResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'reference' => $this->reference(),
            'status' => $this->status,
            'quantity' => (int) $this->quantity,
            'received_quantity' => (int) $this->received_quantity,
            'outstanding_quantity' => $this->outstandingQuantity(),
        ];
    }
}

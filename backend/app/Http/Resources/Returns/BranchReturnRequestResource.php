<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\CustomerReturnRequest;
use App\Models\CustomerReturnRequestItem;
use Illuminate\Http\Request;

/** @mixin CustomerReturnRequest */
class BranchReturnRequestResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'reference_code' => $this->reference_code,
            'status' => $this->status,
            'items' => $this->items->map(fn (CustomerReturnRequestItem $item): array => [
                'id' => (int) $item->id,
                'product_cart_id' => (int) $item->product_cart_id,
                'unit_ordinal' => (int) $item->unit_ordinal,
                'reason' => $item->reason,
                'note' => $item->note,
                'status' => $item->status,
            ])->values()->all(),
        ];
    }
}

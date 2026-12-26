<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\InStoreSaleReturn;
use Illuminate\Http\Request;

/** @mixin InStoreSaleReturn */
class InStoreSaleReturnResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id, 'revision' => $this->revision, 'status' => $this->status,
            'sale_id' => $this->in_store_sale_id, 'sale_number' => $this->sale->invoiceNumber(),
            'created_at' => $this->created_at->toIso8601String(),
            'actual_paid' => $this->actual_paid, 'confirmed_at' => $this->confirmed_at?->toIso8601String(),
            'items' => $this->items->map(fn ($item) => $item->only(['sale_item_id', 'unit_ordinal', 'outcome', 'rejected_condition', 'share', 'amount']))->all(),
        ];
    }
}

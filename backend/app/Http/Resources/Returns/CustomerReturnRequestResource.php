<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\CustomerReturnRequest;
use App\Models\CustomerReturnRequestItem;
use Illuminate\Http\Request;

/** @mixin CustomerReturnRequest */
class CustomerReturnRequestResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'reference_code' => $this->reference_code,
            'status' => $this->status,
            'submitted_at' => $this->submitted_at?->toISOString(),
            'closed_at' => $this->closed_at?->toISOString(),
            'order' => [
                'id' => (int) $this->cart_id,
                'order_number' => $this->order?->order_number,
            ],
            'items' => $this->items->map(fn (CustomerReturnRequestItem $item): array => [
                'id' => (int) $item->id,
                'product_cart_id' => (int) $item->product_cart_id,
                'unit_ordinal' => (int) $item->unit_ordinal,
                'product' => [
                    /** @var string|null */
                    'name' => $item->productCart?->product_snapshot['name'] ?? null,
                    /** @var string|null an order from before 2026-12-22 saved none */
                    'english_name' => $item->productCart?->product_snapshot['english_name'] ?? null,
                    /** @var string|null */
                    'image' => $item->productCart?->product_snapshot['image'] ?? null,
                ],
                'reason' => $item->reason,
                'note' => $item->note,
                'status' => $item->status,
            ])->values()->all(),
        ];
    }
}

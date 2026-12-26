<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\CustomerReturnVisitItem;
use Illuminate\Http\Request;

/** @mixin CustomerReturnVisitItem */
class ReturnFollowUpResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $visit = $this->visit;

        return [
            'id' => (int) $this->id,
            'order' => $visit?->order ? ['id' => (int) $visit->order->id, 'order_number' => $visit->order->order_number] : null,
            'store' => $visit?->store ? ['id' => (int) $visit->store->id, 'name' => $visit->store->name] : null,
            'product_cart_id' => (int) $this->product_cart_id,
            'unit_ordinal' => (int) $this->unit_ordinal,
            'gross_unit_amount' => (float) $this->gross_unit_amount,
            'product' => [
                /** @var string|null */
                'name' => $this->product_snapshot['name'] ?? $this->productCart?->product_snapshot['name'] ?? null,
                /** @var string|null */
                'image' => $this->product_snapshot['image'] ?? $this->productCart?->product_snapshot['image'] ?? null,
            ],
            'reason' => $this->reason,
            'note' => $this->note,
            'promise_resolution' => $this->promise_resolution,
            'promise_resolution_note' => $this->promise_resolution_note,
            'return_request' => $this->returnRequestItem?->returnRequest ? [
                'id' => (int) $this->returnRequestItem->returnRequest->id,
                'reference_code' => $this->returnRequestItem->returnRequest->reference_code,
            ] : null,
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}

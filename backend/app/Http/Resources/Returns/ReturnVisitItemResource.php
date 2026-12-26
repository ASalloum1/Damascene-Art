<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\CustomerReturnVisitItem;
use Illuminate\Http\Request;

/** @mixin CustomerReturnVisitItem */
class ReturnVisitItemResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'product_cart_id' => (int) $this->product_cart_id,
            'unit_ordinal' => (int) $this->unit_ordinal,
            'return_request_item_id' => $this->customer_return_request_item_id === null ? null : (int) $this->customer_return_request_item_id,
            'fulfills_visit_item_id' => $this->fulfills_visit_item_id === null ? null : (int) $this->fulfills_visit_item_id,
            'snapshot' => [
                /** @var string|null */
                'name' => $this->product_snapshot['name'] ?? null,
                /** @var string|null */
                'image' => $this->product_snapshot['image'] ?? null,
                /** @var string|null */
                'code' => $this->product_snapshot['code'] ?? null,
                'price' => isset($this->product_snapshot['price']) ? (float) $this->product_snapshot['price'] : null,
            ],
            'gross_unit_amount' => (float) $this->gross_unit_amount,
            'refundable_amount' => (float) $this->refundable_amount,
            'refund_amount' => $this->refund_amount === null ? null : (float) $this->refund_amount,
            'decision' => $this->decision,
            'reason' => $this->reason,
            'note' => $this->note,
            'promise_resolution' => $this->promise_resolution,
            'promise_resolution_note' => $this->promise_resolution_note,
        ];
    }
}

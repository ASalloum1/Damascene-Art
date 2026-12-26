<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\CustomerReturnVisit;
use Illuminate\Http\Request;

/** @mixin CustomerReturnVisit */
class ReturnVisitResource extends ApiResource
{
    /**
     * @param  array<string, float>  $shippingRefundByReason
     * @param  list<string>  $unitsReturnedBefore  they change what a draft is worth, so its fingerprint covers them
     */
    public function __construct(
        CustomerReturnVisit $visit,
        private readonly float $merchandiseDue,
        private readonly float $shippingDue,
        private readonly array $shippingRefundByReason,
        private readonly float $due,
        private readonly bool $previewValid,
        private readonly array $unitsReturnedBefore,
    ) {
        parent::__construct($visit);
    }

    public function toArray(Request $request): array
    {
        $items = ReturnVisitItemResource::collection($this->items)->resolve();

        return [
            'id' => (int) $this->id,
            'status' => $this->status,
            'order_id' => (int) $this->cart_id,
            'order_number' => $this->order?->order_number,
            'store' => [
                'id' => (int) $this->store_id,
                'name' => $this->store?->name,
            ],
            'return_request' => $this->returnRequest ? [
                'id' => (int) $this->returnRequest->id,
                'reference_code' => $this->returnRequest->reference_code,
            ] : null,
            'merchandise_due_amount' => $this->merchandiseDue,
            'shipping_due_amount' => $this->shippingDue,
            /** @var array{store_error?: float, arrival_damage?: float} */
            'shipping_refund_by_reason' => (object) $this->shippingRefundByReason,
            'due_amount' => $this->due,
            'preview_valid' => $this->previewValid,
            'actual_paid' => $this->actual_paid === null ? null : (float) $this->actual_paid,
            'created_at' => $this->created_at?->toISOString(),
            'confirmed_at' => $this->confirmed_at?->toISOString(),
            'items' => $items,
            'preview_fingerprint' => $this->status === 'draft'
                ? hash('sha256', json_encode([$this->due, $items, $this->unitsReturnedBefore], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE))
                : null,
        ];
    }
}

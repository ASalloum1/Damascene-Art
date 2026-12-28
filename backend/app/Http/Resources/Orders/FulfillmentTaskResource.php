<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * Pieces of an order as the store that prepares them sees them.
 *
 * @mixin OrderItemAllocation
 */
class FulfillmentTaskResource extends ApiResource
{
    public function __construct(OrderItemAllocation $allocation, private readonly Store $destination)
    {
        parent::__construct($allocation);
    }

    public function toArray(Request $request): array
    {
        $order = $this->productCart->cart;

        return [
            'id' => $this->id,
            'order_number' => ApiPresenter::orderNumber($order),
            'order_status' => ApiPresenter::normalizeOrderStatus($order->status),
            'order_cancelled' => ApiPresenter::normalizeOrderStatus($order->status) === 'cancelled',
            'product_name' => $this->productCart->soldName(),
            'unit_price' => $this->productCart->unitPrice(),
            'quantity' => (int) $this->quantity,
            'source_name' => $this->store?->name,
            'destination' => ['name' => $this->destination->name],
            'status' => $this->fulfillment_status,
            'status_label' => ApiPresenter::fulfillmentStatusLabel($this->fulfillment_status),
            // When the piece reached each stop of its way, and since when it waits for the shop.
            'reserved_at' => $this->created_at,
            'handed_off_at' => $this->handed_off_at,
            'received_at' => $this->received_at,
            'shortage_reported_at' => $this->shortage_reported_at,
            'shortage_note' => $this->shortage_note,
            'missing_transfer' => MissingTransferResource::of($this->resource),
            'messages' => $this->messages->map(fn (OrderFulfillmentMessage $message): array => AllocationMessageResource::make($message)->resolve())->values()->all(),
        ];
    }
}

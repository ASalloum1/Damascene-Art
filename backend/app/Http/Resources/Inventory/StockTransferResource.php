<?php

namespace App\Http\Resources\Inventory;

use App\Http\Resources\ApiResource;
use App\Models\StockTransfer;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin StockTransfer */
class StockTransferResource extends ApiResource
{
    public const RELATIONS = ['fromStore', 'toStore', 'events.actor', 'creator', 'restockAllocation.requestLine.restockRequest', 'orderPiece.productCart.cart'];

    public function toArray(Request $request): array
    {
        $this->loadMissing(self::RELATIONS);

        return [
            'id' => $this->id,
            'reference' => $this->reference(),
            'product_id' => $this->product_id,
            'product_name' => $this->product_name,
            'product_image' => $this->product_image,
            'from' => StockLocationResource::make($this->fromStore)->resolve(),
            'to' => StockLocationResource::make($this->toStore)->resolve(),
            'quantity' => (int) $this->quantity,
            'received_quantity' => (int) $this->received_quantity,
            'found_reported_quantity' => (int) $this->found_reported_quantity,
            'found_resolved_quantity' => (int) $this->found_resolved_quantity,
            'lost_quantity' => (int) $this->lost_quantity,
            'outstanding_quantity' => $this->outstandingQuantity(),
            'receivable_quantity' => $this->receivableQuantity(),
            'creator_name' => ApiPresenter::fullName($this->creator?->first_name, $this->creator?->last_name),
            'created_by_admin' => $this->creator?->type === 'admin',
            'restock_allocated' => $this->restockAllocation !== null,
            'request_number' => $this->restockAllocation?->requestLine?->restockRequest?->request_number,
            // The online order whose missing pieces it follows up (ADR 0064).
            'order_number' => $this->orderPiece ? ApiPresenter::orderNumber($this->orderPiece->productCart->cart) : null,
            // Its place reported them missing itself. What is found goes to the order while that still waits.
            'never_left' => $this->neverLeft(),
            'order_waits' => $this->orderWaits(),
            'status' => $this->status,
            'created_at' => $this->created_at?->toIso8601String(),
            'shipped_at' => $this->shipped_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'events' => StockTransferEventResource::collection($this->events)->resolve(),
        ];
    }
}

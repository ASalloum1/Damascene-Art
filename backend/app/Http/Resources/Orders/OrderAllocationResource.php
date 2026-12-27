<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Models\OrderFulfillmentMessage;
use App\Models\OrderItemAllocation;
use App\Models\Store;
use App\Services\customers\OrderStockAllocator;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * Pieces of an order that come from one store, as the online manager sees them.
 *
 * @mixin OrderItemAllocation
 */
class OrderAllocationResource extends ApiResource
{
    /** @param  Cart|null  $order  when it is already read */
    public function __construct(OrderItemAllocation $allocation, private readonly ?Cart $order = null)
    {
        parent::__construct($allocation);
    }

    public function toArray(Request $request): array
    {
        $this->loadMissing(['store', 'messages', 'replacedBy.store', 'replacementFor.store', 'missingTransfer', 'productCart.cart']);
        $order = $this->order ?? $this->productCart?->cart;

        return [
            'id' => $this->id,
            'source' => [
                'id' => $this->store?->id,
                'name' => $this->store?->name,
                'kind' => $this->store?->kind,
            ],
            'destination' => ['name' => Store::query()->where('system_key', 'online-store')->firstOrFail()->name],
            'quantity' => (int) $this->quantity,
            'stock_type' => $this->stock_type,
            'status' => $this->fulfillment_status,
            'status_label' => ApiPresenter::fulfillmentStatusLabel($this->fulfillment_status),
            'order_cancelled' => $order && ApiPresenter::normalizeOrderStatus($order->status) === 'cancelled',
            'shortage_note' => $this->shortage_note,
            'missing_transfer' => MissingTransferResource::of($this->resource),
            'replacement_for' => $this->replacementFor ? [
                'allocation_id' => $this->replacementFor->id,
                'source_name' => $this->replacementFor->store?->name,
            ] : null,
            'replacement' => $this->replacedBy ? [
                'allocation_id' => $this->replacedBy->id,
                'source_name' => $this->replacedBy->store?->name,
            ] : null,
            /** @var list<array{store_id: int, name: string, kind: string, available_quantity: int, stock_type: string}> */
            'alternatives' => $this->fulfillment_status === 'shortage'
                ? app(OrderStockAllocator::class)->suggestedAlternativeSources($this->resource)
                : [],
            'messages' => $this->messages->map(fn (OrderFulfillmentMessage $message): array => AllocationMessageResource::make($message)->resolve())->values()->all(),
        ];
    }
}

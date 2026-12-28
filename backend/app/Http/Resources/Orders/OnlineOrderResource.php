<?php

namespace App\Http\Resources\Orders;

use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Services\customers\OrderTotals;
use App\Services\online\OrderRefusalService;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * An order as the online manager prepares, ships and closes it: its row in the list, and all that is left to know.
 *
 * @mixin Cart
 */
class OnlineOrderResource extends OnlineOrderRowResource
{
    /**
     * @param  Store  $onlineStore  where the pieces of the order come together
     * @param  list<array{store_id: int, name: string, kind: string}>  $refusalDestinations
     * @param  array<int, list<array{store_id: int, name: string, kind: string, available_quantity: int, stock_type: string}>>  $alternatives  the other places that could send missing pieces, by the piece's id
     */
    public function __construct(Cart $order, private readonly Store $onlineStore, private readonly array $refusalDestinations, array $alternatives)
    {
        parent::__construct($order, $alternatives);
    }

    public function toArray(Request $request): array
    {
        $shippingFee = (float) ($this->shipping?->shipping_fee ?? 0);
        $wrappingFee = OrderTotals::legacyWrappingCost($this->shipping?->wrapping_type);

        return [
            ...parent::toArray($request),
            'status_label' => ApiPresenter::orderStatusLabel($this->status),
            ...ApiPresenter::paymentMethod($this->payment_method),
            'shipping_fee' => round($shippingFee, 2),
            'total' => round($this->itemsTotal() + $shippingFee + $wrappingFee, 2),
            'shipping' => $this->shipping ? OrderShippingResource::make($this->shipping)->resolve() : null,
            'max_agreed_shipping_price' => Shipping::MAX_AGREED_SHIPPING_PRICE,
            'shipped_at' => $this->shipped_at,
            'cancelled_at' => $this->cancelled_at,
            'parcel_count' => $this->shipped_at ? 1 : 0,
            'delivered_at' => $this->completed_at,
            'delivered_by' => OrderRefusalService::person($this->deliveredBy),
            'refusal' => $this->refusal ? OrderRefusalResource::make($this->refusal)->resolve() : null,
            /** @var list<array{store_id: int, name: string, kind: string}> */
            'refusal_destinations' => $this->refusalDestinations,
            'items' => $this->productCarts->map(fn (ProductCart $line): array => [
                'id' => $line->id,
                'product_id' => $line->product_id,
                'product_name' => $line->soldName(),
                'quantity' => (int) $line->count,
                'returned_ordinals' => $line->returnedOrdinals(),
                'unit_price' => $line->unitPrice(),
                'line_total' => (float) ($line->sum_price ?? 0),
                'allocations' => $line->allocations
                    ->map(fn (OrderItemAllocation $allocation): array => OrderAllocationResource::make($allocation, $this->onlineStore, $this->alternatives[$allocation->id] ?? [])->resolve())
                    ->values()
                    ->all(),
            ])->values()->all(),
        ];
    }
}

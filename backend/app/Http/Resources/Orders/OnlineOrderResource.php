<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Services\customers\OrderTotals;
use App\Services\online\NoDefectRefusalCounts;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\online\OrderRefusalService;
use App\Support\ApiPresenter;
use App\Support\DomesticDelivery;
use Illuminate\Http\Request;

/**
 * An order as the online manager prepares, ships and closes it.
 *
 * @mixin Cart
 */
class OnlineOrderResource extends ApiResource
{
    /**
     * @param  Store  $onlineStore  where the pieces of the order come together
     * @param  list<array{store_id: int, name: string, kind: string}>  $refusalDestinations
     * @param  array<int, list<array{store_id: int, name: string, kind: string, available_quantity: int, stock_type: string}>>  $alternatives  the other places that could send missing pieces, by the piece's id
     * @param  array<int, int>|null  $noDefectRefusals  a list's preloaded counts (#303)
     */
    public function __construct(
        Cart $order,
        private readonly Store $onlineStore,
        private readonly array $refusalDestinations,
        private readonly array $alternatives,
        private readonly ?array $noDefectRefusals = null,
    ) {
        parent::__construct($order);
    }

    public function toArray(Request $request): array
    {
        $status = ApiPresenter::normalizeOrderStatus($this->status);
        $shippingFee = (float) ($this->shipping?->shipping_fee ?? 0);
        $itemsTotal = (float) ($this->total_price_after_coupon ?? $this->total_price_before_coupon ?? $this->productCarts->sum('sum_price'));
        $wrappingFee = OrderTotals::legacyWrappingCost($this->shipping?->wrapping_type);

        // Deliver and refuse both end a shipped parcel (#297).
        $shippedParcel = $status === 'shipped' && $this->shipped_at !== null;
        $domestic = DomesticDelivery::includes($this->resource);

        return [
            'id' => $this->id,
            'order_number' => ApiPresenter::orderNumber($this->resource),
            'status' => $status,
            'status_label' => ApiPresenter::orderStatusLabel($this->status),
            'customer' => [
                'name' => ApiPresenter::fullName($this->customer?->user?->first_name, $this->customer?->user?->last_name),
                'email' => $this->customer?->user?->email,
                'phone' => $this->shipping?->recipient_phone ?? $this->customer?->user?->phone,
            ],
            ...ApiPresenter::paymentMethod($this->payment_method),
            'item_total' => round($itemsTotal, 2),
            'shipping_fee' => round($shippingFee, 2),
            'wrapping_fee' => $wrappingFee,
            'total' => round($itemsTotal + $shippingFee + $wrappingFee, 2),
            'shipping' => $this->shipping ? OrderShippingResource::make($this->shipping)->resolve() : null,
            'max_agreed_shipping_price' => Shipping::MAX_AGREED_SHIPPING_PRICE,
            'placed_at' => $this->placed_at ?? $this->created_at,
            'shipped_at' => $this->shipped_at,
            'cancelled_at' => $this->cancelled_at,
            'parcel_count' => $this->shipped_at ? 1 : 0,
            'delivered_at' => $this->completed_at,
            'delivered_by' => OrderRefusalService::person($this->deliveredBy),
            'refusal' => $this->refusal ? OrderRefusalResource::make($this->refusal)->resolve() : null,
            'is_domestic' => $domestic,
            'can_deliver' => $shippedParcel,
            'can_refuse' => $shippedParcel && $domestic,
            /** @var list<array{store_id: int, name: string, kind: string}> */
            'refusal_destinations' => $this->refusalDestinations,
            'customer_no_defect_refusals' => NoDefectRefusalCounts::of($this->customer_id, $this->noDefectRefusals),
            'can_cancel' => ! OnlineOrderFulfillmentService::isPastPreparation($this->resource),
            'can_ship' => in_array($status, ['new', 'processing'], true)
                && $this->productCarts->flatMap->allocations->every(fn (OrderItemAllocation $allocation): bool => in_array($allocation->fulfillment_status, ['received', 'replaced'], true)),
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

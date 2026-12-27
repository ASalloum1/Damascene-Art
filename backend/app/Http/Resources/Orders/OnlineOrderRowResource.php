<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Services\customers\OrderTotals;
use App\Services\online\NoDefectRefusalCounts;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Support\ApiPresenter;
use App\Support\DomesticDelivery;
use Illuminate\Http\Request;

/**
 * An order in the online manager's list: what a row shows, what the list searches, filters, sorts and counts by, and what
 * says whose turn it is. OnlineOrderResource adds the rest when the order is opened (#404).
 *
 * @mixin Cart
 */
class OnlineOrderRowResource extends ApiResource
{
    /**
     * @param  array<int, list<array{store_id: int, name: string, kind: string, available_quantity: int, stock_type: string}>>  $alternatives  the other places that could send missing pieces, by the piece's id
     * @param  array<int, int>|null  $noDefectRefusals  a list's preloaded counts (#303)
     */
    public function __construct(Cart $order, protected readonly array $alternatives, private readonly ?array $noDefectRefusals = null)
    {
        parent::__construct($order);
    }

    public function toArray(Request $request): array
    {
        $status = ApiPresenter::normalizeOrderStatus($this->status);
        $wrappingFee = OrderTotals::legacyWrappingCost($this->shipping?->wrapping_type);

        // Deliver and refuse both end a shipped parcel (#297).
        $shippedParcel = $status === 'shipped' && $this->shipped_at !== null;
        $domestic = DomesticDelivery::includes($this->resource);

        return [
            'id' => $this->id,
            'order_number' => ApiPresenter::orderNumber($this->resource),
            'status' => $status,
            'customer' => [
                'name' => ApiPresenter::fullName($this->customer?->user?->first_name, $this->customer?->user?->last_name),
                'email' => $this->customer?->user?->email,
                'phone' => $this->shipping?->recipient_phone ?? $this->customer?->user?->phone,
            ],
            'item_total' => round($this->itemsTotal(), 2),
            'wrapping_fee' => $wrappingFee,
            'shipping' => $this->shipping ? [
                'recipient_name' => $this->shipping->recipient_name,
                'recipient_phone' => $this->shipping->recipient_phone,
            ] : null,
            'placed_at' => $this->placed_at ?? $this->created_at,
            'refusal' => $this->refusal ? [
                'id' => $this->refusal->id,
                'destination' => [
                    /** @var string|null */
                    'name' => $this->refusal->destinationStore?->name,
                    /** @var string|null */
                    'kind' => $this->refusal->destinationStore?->kind,
                ],
                'received_at' => $this->refusal->received_at,
            ] : null,
            'is_domestic' => $domestic,
            'can_deliver' => $shippedParcel,
            'can_refuse' => $shippedParcel && $domestic,
            'customer_no_defect_refusals' => NoDefectRefusalCounts::of($this->customer_id, $this->noDefectRefusals),
            'can_cancel' => ! OnlineOrderFulfillmentService::isPastPreparation($this->resource),
            'can_ship' => in_array($status, ['new', 'processing'], true)
                && $this->productCarts->flatMap->allocations->every(fn (OrderItemAllocation $allocation): bool => in_array($allocation->fulfillment_status, ['received', 'replaced'], true)),
            'items' => $this->productCarts->map(fn (ProductCart $line): array => [
                'product_id' => $line->product_id,
                'product_name' => $line->soldName(),
                'line_total' => (float) ($line->sum_price ?? 0),
                'allocations' => $line->allocations->map(fn (OrderItemAllocation $allocation): array => [
                    'id' => $allocation->id,
                    'source' => ['name' => $allocation->store?->name, 'kind' => $allocation->store?->kind],
                    'status' => $allocation->fulfillment_status,
                    'missing_transfer' => MissingTransferResource::of($allocation),
                    /** @var list<array{store_id: int, name: string, kind: string, available_quantity: int, stock_type: string}> */
                    'alternatives' => $this->alternatives[$allocation->id] ?? [],
                ])->values()->all(),
            ])->values()->all(),
        ];
    }

    protected function itemsTotal(): float
    {
        return (float) ($this->total_price_after_coupon ?? $this->total_price_before_coupon ?? $this->productCarts->sum('sum_price'));
    }
}

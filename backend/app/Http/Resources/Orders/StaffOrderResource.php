<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Store;
use App\Services\customers\OrderTotals;
use App\Services\online\NoDefectRefusalCounts;
use App\Services\online\OrderRefusalService;
use App\Support\ApiPresenter;
use App\Support\DomesticDelivery;
use App\Support\OrderShare;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * An order as the admin sees it, or only the part of one store as its manager sees it.
 *
 * @mixin Cart
 */
class StaffOrderResource extends ApiResource
{
    /** @param  array<int, int>|null  $noDefectRefusals  a list's preloaded counts (#303) */
    public function __construct(
        Cart $order,
        private readonly ?Store $store = null,
        private readonly ?array $noDefectRefusals = null,
    ) {
        parent::__construct($order);
    }

    public function toArray(Request $request): array
    {
        [$subtotal, $merchandiseTotal, $discount] = OrderShare::merchandise($this->resource, $this->store);
        $customerShippingCost = (float) ($this->shipping?->shipping_fee ?? 0);
        $customerWrappingCost = OrderTotals::legacyWrappingCost($this->shipping?->wrapping_type);
        $shippingCost = $this->store ? 0.0 : $customerShippingCost;
        $wrappingCost = $this->store ? 0.0 : $customerWrappingCost;
        $lines = OrderShare::lines($this->resource, $this->store);
        $stores = $this->productCarts
            ->map(fn (ProductCart $line): ?array => $line->product_snapshot['store'] ?? null)
            ->filter()
            ->unique('id')
            ->values();
        $status = ApiPresenter::normalizeOrderStatus($this->status);

        return [
            'id' => $this->id,
            'order_number' => ApiPresenter::orderNumber($this->resource),
            /** @var string|null */
            'store' => $this->store?->name ?? match ($stores->count()) {
                0 => null,
                1 => $stores->first()['name'],
                default => 'متعدد',
            },
            /** @var list<array{id: int, name: string}> */
            'stores' => $stores->all(),
            'customer' => ApiPresenter::fullName($this->customer?->user?->first_name, $this->customer?->user?->last_name),
            'email' => $this->customer?->user?->email,
            'products_count' => $lines->count(),
            'items_count' => (int) $lines->sum('count'),
            'amount' => round($merchandiseTotal + $shippingCost + $wrappingCost, 2),
            'wrapping_fee' => $wrappingCost,
            'order_total' => round(OrderShare::merchandise($this->resource)[1] + $customerShippingCost + $customerWrappingCost, 2),
            'subtotal' => round($subtotal, 2),
            'discount' => round($discount, 2),
            ...ApiPresenter::paymentMethod($this->payment_method),
            'status' => $status,
            'status_label' => ApiPresenter::orderStatusLabel($this->status),
            'date' => $this->placed_at ?? $this->created_at,
            'delivered_at' => $this->completed_at,
            'delivered_by' => OrderRefusalService::person($this->deliveredBy),
            'refusal' => $this->refusal ? OrderRefusalResource::make($this->refusal)->resolve() : null,
            // The admin's count (#303, #194); a branch manager's scoped view does not show it.
            'customer_no_defect_refusals' => $this->store ? null : NoDefectRefusalCounts::of($this->customer_id, $this->noDefectRefusals),
            'is_domestic' => DomesticDelivery::includes($this->resource),
            // «تم التسليم» follows the online rule on an online order; a legacy order has no shipped_at rule.
            'can_deliver' => $status === 'shipped'
                && ($this->shipped_at !== null || $this->productCarts->every(fn (ProductCart $line): bool => $line->allocations->isEmpty())),
            'shipping' => $this->shipping ? OrderShippingResource::make($this->shipping)->resolve() : null,
            'items' => $lines
                ->map(fn (ProductCart $line): array => [
                    'product_id' => $line->product_id,
                    /** @var string|null */
                    'product_name' => $line->product_snapshot['name'] ?? $line->product?->name,
                    /** @var string|null */
                    'store' => $line->product_snapshot['store']['name'] ?? null,
                    'quantity' => (int) $line->count,
                    'returned_ordinals' => $line->returnedOrdinals(),
                    'price' => (float) ($line->sum_price ?? 0),
                    /**
                     * Where the line's pieces come from, so a split line names each source with its count.
                     *
                     * @var list<array{name: string|null, quantity: int}>
                     */
                    'sources' => $this->store ? [] : $line->allocations
                        ->reject(fn (OrderItemAllocation $allocation): bool => $allocation->fulfillment_status === 'replaced')
                        ->sortBy('id')
                        ->groupBy('store_id')
                        ->map(fn (Collection $group): array => [
                            'name' => $group->first()->store?->name,
                            'quantity' => (int) $group->sum('quantity'),
                        ])
                        ->values()
                        ->all(),
                    // Where each piece stands, to say whose turn it is. Read only: the admin does not act on pieces.
                    /** @var list<array{id: int, source: array{name: string|null, kind: string|null}, quantity: int, status: string}> */
                    'pieces' => $this->store ? [] : $line->allocations
                        ->sortBy('id')
                        ->map(fn (OrderItemAllocation $allocation): array => [
                            'id' => $allocation->id,
                            'source' => ['name' => $allocation->store?->name, 'kind' => $allocation->store?->kind],
                            'quantity' => (int) $allocation->quantity,
                            'status' => $allocation->fulfillment_status,
                        ])
                        ->values()
                        ->all(),
                ])
                ->values()
                ->all(),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

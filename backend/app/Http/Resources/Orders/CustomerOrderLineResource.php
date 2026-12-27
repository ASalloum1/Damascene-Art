<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Products\CatalogProductResource;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;

/** @mixin ProductCart */
class CustomerOrderLineResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $product = $this->product;
        $snapshot = $this->product_snapshot;

        return [
            'id' => $this->id,
            'cart_id' => $this->cart_id,
            'product_id' => $this->product_id,
            'count' => (int) $this->count,
            'sum_price' => $this->sum_price,
            /**
             * As it was sold (an older order saved fewer fields), or as it is now when the line has no saved copy.
             * A saved line may name its supplying branch for staff; customers never see it (#322).
             *
             * @var array{
             *     id?: int, product_id?: int, code?: string|null, name?: string|null, english_name?: string|null, image?: string|null, price?: float|string,
             *     refundable_unit_prices?: list<string>, old_price?: float|null, new_price?: float|null, status?: string, status_label?: string,
             *     average_rate?: float|null, category?: array{id: int, name: string}|string|null, category_id?: int|null, specifications?: string|null,
             * }|CatalogProductResource|null
             */
            'product' => is_array($snapshot)
                ? Arr::except($snapshot, ['store', 'store_id', 'amount'])
                : ($product ? CatalogProductResource::make($product)->resolve() : null),
            'allocations' => $this->allocations
                ->map(fn (OrderItemAllocation $allocation): array => [
                    'store_id' => (int) $allocation->store_id,
                    /** @var string|null */
                    'source_name' => $allocation->store?->name,
                    'quantity' => (int) $allocation->quantity,
                    'stock_type' => $allocation->stock_type,
                ])
                ->values()
                ->all(),
            // Only a line of the open cart has these (ProductService::presentCartLines, CartPricingService).
            ...($this->getAttribute('max_quantity') !== null ? [
                /** @var bool */
                'in_stock' => $this->in_stock,
                /** @var bool */
                'quantity_available' => $this->quantity_available,
                /** @var int */
                'max_quantity' => $this->max_quantity,
                /** @var bool */
                'customer_visible' => $this->customer_visible,
            ] : []),
            ...($this->getAttribute('current_unit_price') !== null ? [
                'current_unit_price' => (float) $this->current_unit_price,
                'current_sum_price' => (float) $this->current_sum_price,
                'price_changed' => (bool) $this->price_changed,
            ] : []),
        ];
    }
}

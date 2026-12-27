<?php

namespace App\Http\Resources\Carts;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Products\ProductRecordResource;
use App\Models\ProductCart;
use Illuminate\Http\Request;

/**
 * A line of an open cart, with the prices of now that CartPricingService::presentCartQuote() gave it.
 *
 * @mixin ProductCart
 */
class CartLineResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'cart_id' => $this->cart_id,
            'count' => $this->count,
            'sum_price' => $this->sum_price,
            'product_id' => $this->product_id,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            /** @var float */
            'current_unit_price' => $this->current_unit_price,
            /** @var float */
            'current_sum_price' => $this->current_sum_price,
            /** @var bool */
            'price_changed' => $this->price_changed,
            /** @var bool */
            'in_stock' => $this->in_stock,
            /** @var bool whether the wanted count can be bought now */
            'quantity_available' => $this->quantity_available,
            /** @var int */
            'max_quantity' => $this->max_quantity,
            /** @var bool */
            'customer_visible' => $this->customer_visible,
            'product' => $this->product ? ProductRecordResource::make($this->product)->resolve() : null,
            ...($this->resource->relationLoaded('allocations') ? [
                /** @var list<null> empty before the order is placed */
                'allocations' => $this->allocations->all(),
            ] : []),
        ];
    }
}

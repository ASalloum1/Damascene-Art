<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\customers\OrderTotals;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin Cart */
class LatestOrderResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'order_number' => ApiPresenter::orderNumber($this->resource),
            'status' => $this->status,
            'coupon_name' => $this->coupon_name,
            'feedback' => $this->feedback,
            'rate' => $this->rate,
            'note' => $this->note,
            'secondary_phone' => $this->secondary_phone,
            'items_count' => (int) $this->productCarts->sum('count'),
            'products_count' => $this->productCarts->count(),
            // Same total as «طلباتي», including historical charges only.
            'total_price' => app(OrderTotals::class)->forCart($this->resource)['total_price'],
            'total_price_before_coupon' => $this->total_price_before_coupon,
            'total_price_after_coupon' => $this->total_price_after_coupon,
            'shipping' => $this->shipping ? [
                'id' => $this->shipping->id,
                'country' => $this->shipping->country,
                'street' => $this->shipping->street,
                'city' => $this->shipping->city,
                'zip_code' => $this->shipping->zip_code,
                'shipping_type' => $this->shipping->shipping_type,
                'created_at' => $this->shipping->created_at,
                'updated_at' => $this->shipping->updated_at,
            ] : null,
            'product_carts' => $this->productCarts->map(fn (ProductCart $line): array => [
                'id' => $line->id,
                'cart_id' => $line->cart_id,
                'product_id' => $line->product_id,
                'count' => (int) $line->count,
                'sum_price' => $line->sum_price,
                'created_at' => $line->created_at,
                'updated_at' => $line->updated_at,
                'product' => $line->product ? [
                    'id' => $line->product->id,
                    'name' => $line->product->name,
                    'image' => $line->product->image,
                    'status' => $line->product->status,
                    'old_price' => $line->product->old_price,
                    'new_price' => $line->product->new_price,
                ] : null,
            ])->values()->all(),
            'placed_at' => $this->placed_at,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

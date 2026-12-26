<?php

namespace App\Http\Resources\Carts;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Models\ProductCart;
use Illuminate\Http\Request;

/**
 * The open cart of a customer, with the prices of now that CartPricingService::presentCartQuote() gave
 * it. A cart that this same request made has only the columns that were set.
 *
 * @mixin Cart
 */
class CartResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $isNew = $this->wasRecentlyCreated;

        return [
            'id' => $this->id,
            'customer_id' => $this->customer_id,
            'status' => $this->status,
            ...($isNew ? [] : [
                'feedback' => $this->feedback,
                'rate' => $this->rate,
                'note' => $this->note,
                'secondary_phone' => $this->secondary_phone,
                'coupon_name' => $this->coupon_name,
            ]),
            'total_price_after_coupon' => $this->total_price_after_coupon,
            'total_price_before_coupon' => $this->total_price_before_coupon,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            ...($isNew ? [] : [
                'order_number' => $this->order_number,
                'payment_method' => $this->payment_method,
                'placed_at' => $this->placed_at,
            ]),
            'last_items_changed_at' => $this->last_items_changed_at,
            'pricing_revision' => $this->pricing_revision,
            ...($isNew ? [] : [
                'shipped_by_user_id' => $this->shipped_by_user_id,
                'cancelled_by_user_id' => $this->cancelled_by_user_id,
                'shipped_at' => $this->shipped_at,
                'cancelled_at' => $this->cancelled_at,
                'processing_at' => $this->processing_at,
                'completed_at' => $this->completed_at,
                'returned_at' => $this->returned_at,
                'delivered_by_user_id' => $this->delivered_by_user_id,
                'refused_at' => $this->refused_at,
                'language' => $this->language,
                'invoice_resent_on' => $this->invoice_resent_on,
                'invoice_resends' => $this->invoice_resends,
            ]),
            /** @var bool a price changed since the customer added the product, so checkout asks to accept it */
            'price_review_required' => $this->price_review_required,
            /** @var string sent back with the checkout to accept exactly these prices */
            'price_review_token' => $this->price_review_token,
            /** @var list<CartLineResource> */
            'product_carts' => $this->productCarts->map(fn (ProductCart $line): array => CartLineResource::make($line)->resolve())->values()->all(),
            ...($this->resource->relationLoaded('shipping') ? [
                /** @var null a cart has no shipping before the order is placed */
                'shipping' => $this->shipping,
            ] : []),
        ];
    }
}

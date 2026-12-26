<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\Accounts\CustomerProfileResource;
use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\customers\OrderTotals;
use App\Services\returns\OrderReturnWindow;
use App\Support\ApiPresenter;
use App\Support\DomesticDelivery;
use App\Support\ReviewVisibility;
use Illuminate\Http\Request;

/**
 * An order as its own customer sees it.
 *
 * @mixin Cart
 */
class CustomerOrderResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $totals = app(OrderTotals::class)->forCart($this->resource);
        $status = ApiPresenter::normalizeOrderStatus($this->status);

        return [
            'id' => $this->id,
            'order_number' => ApiPresenter::orderNumber($this->resource),
            'status' => $status,
            'status_label' => ApiPresenter::orderStatusLabel($this->status),
            ...ApiPresenter::paymentMethod($this->payment_method),
            'coupon_name' => $this->coupon_name,
            'feedback' => $this->feedback,
            'rate' => $this->rate,
            'note' => $this->note,
            'secondary_phone' => $this->secondary_phone,
            'items_count' => (int) $this->productCarts->sum('count'),
            'products_count' => $this->productCarts->count(),
            ...$totals,
            'total_price_before_coupon' => $this->total_price_before_coupon,
            'total_price_after_coupon' => $this->total_price_after_coupon,
            'customer' => $this->customer?->user ? CustomerProfileResource::make($this->customer->user)->resolve() : null,
            'shipping' => $this->shipping ? CustomerOrderShippingResource::make($this->shipping, $status)->resolve() : null,
            'is_domestic' => DomesticDelivery::includes($this->resource),
            'store_review' => $this->storeReview ? [
                'rating' => (int) $this->storeReview->rate,
                'status' => ReviewVisibility::customerStatus($this->storeReview),
            ] : null,
            'product_carts' => $this->productCarts
                ->map(fn (ProductCart $line): array => [
                    ...CustomerOrderLineResource::make($line)->resolve(),
                    'returned_ordinals' => $line->returnedOrdinals(),
                ])
                ->values()
                ->all(),
            'placed_at' => $this->placed_at,
            'shipped_at' => $this->shipped_at,
            // #297: legacy deliveries keep no date for the customer; their window still runs from the last update.
            'delivered_at' => $this->completed_at,
            'return_window' => OrderReturnWindow::summary($this->resource),
            'tracking_steps' => ApiPresenter::trackingSteps($this->resource),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

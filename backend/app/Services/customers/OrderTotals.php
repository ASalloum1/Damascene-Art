<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Support\ApiPresenter;

/**
 * What a placed order costs the customer: the merchandise after the coupon, plus
 * shipping and gift wrapping. «طلباتي» and the account page's latest orders read
 * the same figures.
 */
class OrderTotals
{
    public function __construct(
        private readonly ShippingQuoteService $shippingQuoteService,
    ) {}

    /**
     * @return array{subtotal: float, discount: float, shipping_cost: float, wrapping_cost: float, total_price: float}
     */
    public function forCart(Cart $cart): array
    {
        $merchandiseTotal = (float) ($cart->total_price_after_coupon ?? $cart->total_price_before_coupon ?? 0);
        $subtotal = (float) ($cart->total_price_before_coupon ?? 0);
        $shippingCost = $cart->shipping?->shipping_fee !== null
            ? (float) $cart->shipping->shipping_fee
            : $this->shippingQuoteService->defaultFee(
                ApiPresenter::normalizeShippingType($cart->shipping?->shipping_type),
            );
        $wrappingCost = $this->wrappingCost(ApiPresenter::normalizeWrappingType($cart->shipping?->wrapping_type));

        return [
            'subtotal' => $subtotal,
            // To the cent, so a sum such as 128.01999999999998 never reaches the customer.
            'discount' => round(max(0, $subtotal - $merchandiseTotal), 2),
            'shipping_cost' => $shippingCost,
            'wrapping_cost' => $wrappingCost,
            'total_price' => round($merchandiseTotal + $shippingCost + $wrappingCost, 2),
        ];
    }

    public function wrappingCost(string $wrappingType): float
    {
        return match ($wrappingType) {
            'wooden_box' => 20.0,
            'gift' => 30.0,
            default => 0.0,
        };
    }
}

<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Support\ApiPresenter;

/**
 * The merchandise after the coupon plus only fees accepted at checkout on older orders.
 * A missing fee never authorizes a tariff lookup (ADR 0009).
 */
class OrderTotals
{
    /**
     * @return array{subtotal: float, discount: float, shipping_cost: float, wrapping_cost: float, total_price: float}
     */
    public function forCart(Cart $cart): array
    {
        $merchandiseTotal = (float) ($cart->total_price_after_coupon ?? $cart->total_price_before_coupon ?? 0);
        $subtotal = (float) ($cart->total_price_before_coupon ?? 0);
        $shippingCost = (float) ($cart->shipping?->shipping_fee ?? 0);
        $wrappingCost = self::legacyWrappingCost($cart->shipping?->wrapping_type);

        return [
            'subtotal' => $subtotal,
            // To the cent, so a sum such as 128.01999999999998 never reaches the customer.
            'discount' => round(max(0, $subtotal - $merchandiseTotal), 2),
            'shipping_cost' => $shippingCost,
            'wrapping_cost' => $wrappingCost,
            'total_price' => round($merchandiseTotal + $shippingCost + $wrappingCost, 2),
        ];
    }

    // Older orders saved the option, not its amount. Keep its original price fixed.
    public static function legacyWrappingCost(?string $wrappingType): float
    {
        return match (ApiPresenter::normalizeWrappingType($wrappingType)) {
            'wooden_box' => 20.0,
            'gift' => 30.0,
            default => 0.0,
        };
    }
}

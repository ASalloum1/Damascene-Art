<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\SpecialCoupon;

class CartPricingService
{
    public function syncCartTotals(Cart $cart, Customer $customer, float $totalPriceBeforeCoupon): Cart
    {
        $totalPriceBeforeCoupon = round(max(0, $totalPriceBeforeCoupon), 2);
        $coupon = $this->findStoredCouponForCustomer($customer, $cart->coupon_name);

        $cart->forceFill([
            'total_price_before_coupon' => $totalPriceBeforeCoupon,
            'total_price_after_coupon' => $this->calculateDiscountedTotalFromCoupon($totalPriceBeforeCoupon, $coupon),
        ])->save();

        return $cart;
    }

    public function applyCouponToCart(Cart $cart, Coupon|SpecialCoupon $coupon): Cart
    {
        $totalPriceBeforeCoupon = (float) ($cart->total_price_before_coupon ?? 0);

        $cart->forceFill([
            'coupon_name' => $coupon->code,
            'total_price_after_coupon' => $this->calculateDiscountedTotalFromCoupon($totalPriceBeforeCoupon, $coupon),
        ])->save();

        return $cart;
    }

    public function findActiveCouponForCustomer(Customer $customer, string $code): Coupon|SpecialCoupon|null
    {
        $normalizedCode = $this->normalizeCode($code);

        return SpecialCoupon::query()
            ->where('customer_id', $customer->id)
            ->where('code', $normalizedCode)
            ->where('is_active', true)
            ->first()
            ?? Coupon::query()
                ->where('code', $normalizedCode)
                ->where('is_active', true)
                ->first();
    }

    public function findStoredCouponForCustomer(Customer $customer, ?string $code): Coupon|SpecialCoupon|null
    {
        $normalizedCode = $this->normalizeCode($code);

        if ($normalizedCode === null) {
            return null;
        }

        return SpecialCoupon::query()
            ->where('customer_id', $customer->id)
            ->where('code', $normalizedCode)
            ->first()
            ?? Coupon::query()
                ->where('code', $normalizedCode)
                ->first();
    }

    public function calculateDiscountedTotalFromCoupon(float $totalPriceBeforeCoupon, Coupon|SpecialCoupon|null $coupon): float
    {
        $totalPriceBeforeCoupon = round(max(0, $totalPriceBeforeCoupon), 2);

        if (! $coupon) {
            return $totalPriceBeforeCoupon;
        }

        $value = (float) ($coupon->value ?? 0);

        $discountedTotal = match (strtolower((string) $coupon->type)) {
            'percentage' => $totalPriceBeforeCoupon - (($totalPriceBeforeCoupon * $value) / 100),
            'fixed' => $totalPriceBeforeCoupon - $value,
            default => $totalPriceBeforeCoupon,
        };

        return round(max(0, $discountedTotal), 2);
    }

    private function normalizeCode(?string $code): ?string
    {
        if ($code === null) {
            return null;
        }

        $normalizedCode = strtoupper(trim($code));

        return $normalizedCode !== '' ? $normalizedCode : null;
    }
}

<?php

namespace App\Services\backoffice;

use App\Models\Coupon;
use App\Services\customers\CartPricingService;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PosCouponService
{
    /** Call under the same branch lock as quantity edits. A draft never reserves a use. */
    public function updateDraft(object $draft, int $revision, ?string $code): array
    {
        abort_unless((int) $draft->revision === $revision, 409);
        $coupon = $code === null ? null : $this->terms($this->available($code));
        $updated = DB::table('pos_drafts')->where('id', $draft->id)->where('revision', $revision)->update([
            'revision' => $revision + 1,
            'coupon' => $coupon ? json_encode($coupon, JSON_THROW_ON_ERROR) : null,
            'updated_at' => now(),
        ]);
        abort_unless($updated === 1, 409);

        return ['revision' => $revision + 1, 'coupon' => $coupon];
    }

    /** Called inside confirmation, after the idempotency and stock checks. */
    public function redeem(string $code, ?array $expected, float $subtotal): array
    {
        $coupon = $this->available($code);
        if ($expected !== null && $this->terms($coupon) != $expected) {
            throw ValidationException::withMessages(['coupon_code' => 'Coupon terms changed. Apply the code again.']);
        }
        $total = app(CartPricingService::class)->calculateDiscountedTotalFromCoupon($subtotal, $coupon);
        $coupon->increment('pos_usage_count');

        return ['id' => $coupon->id, 'total' => $total, 'discount' => round($subtotal - $total, 2)];
    }

    private function terms(Coupon $coupon): array
    {
        return ['id' => $coupon->id, 'code' => $coupon->code, 'type' => $coupon->type, 'value' => (float) $coupon->value];
    }

    private function available(string $code): Coupon
    {
        // Walk-ins have no customer identity. SpecialCoupon is never eligible.
        $coupon = Coupon::query()->where('code', strtoupper(trim($code)))->where('is_active', true)->lockForUpdate()->first();
        $now = now();
        if (! $coupon || ! in_array($coupon->type, ['percentage', 'fixed'], true)
            || $coupon->value <= 0 || ($coupon->type === 'percentage' && $coupon->value > 100)
            || $coupon->pos_starts_at?->gt($now) || $coupon->pos_ends_at?->lte($now)
            || ($coupon->pos_usage_limit !== null && $coupon->pos_usage_count >= $coupon->pos_usage_limit)) {
            throw ValidationException::withMessages(['coupon_code' => 'Invalid or unavailable coupon.']);
        }

        return $coupon;
    }
}

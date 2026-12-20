<?php

namespace App\Support;

use App\Models\Cart;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Refusals and returns are recorded only for shipments within Syria (ADR 0044). */
final class DomesticDelivery
{
    public static function includes(Cart $order): bool
    {
        // Checkout accepts a free-text country. Older domestic orders can lack a shipping row entirely.
        $country = Str::lower(Str::squish((string) $order->shipping?->country));

        return in_array($country, [
            '', 'سوريا', 'سورية', 'الجمهورية العربية السورية', 'syria', 'syrian arab republic', 'sy', 'syr',
        ], true);
    }

    public static function assertEligible(Cart $order): void
    {
        if (! self::includes($order)) {
            throw ValidationException::withMessages([
                'international_order' => 'For orders shipped outside Syria, contact the team to arrange a refusal or return.',
            ]);
        }
    }
}

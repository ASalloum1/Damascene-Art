<?php

namespace App\Support;

use App\Models\Cart;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Refusals and returns are recorded only for shipments within Syria (ADR 0044). */
final class DomesticDelivery
{
    private const NAMES = [
        'سوريا', 'سوريه', 'الجمهوريه العربيه السوريه', 'syria', 'syrian arab republic', 'sy', 'syr',
    ];

    public static function includes(Cart $order): bool
    {
        // Checkout accepts a free-text country, often with a city after it. Older domestic orders can
        // lack a shipping row entirely. Drop vowel marks and punctuation, and read a final ه as ة.
        $country = preg_replace(['/\p{M}+/u', '/[^\p{L}\p{N}]+/u'], ['', ' '], (string) $order->shipping?->country);
        $country = Str::lower(trim(str_replace('ة', 'ه', (string) $country)));

        return $country === '' || Str::startsWith($country.' ', array_map(fn (string $name): string => $name.' ', self::NAMES));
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

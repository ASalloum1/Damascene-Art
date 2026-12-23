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
        return self::isSyria($order->shipping?->country);
    }

    public static function isSyria(?string $country): bool
    {
        // Only a missing or blank saved country gets the legacy domestic default.
        $country = (string) $country;
        if (mb_trim($country) === '') {
            return true;
        }

        $country = preg_replace(['/[\p{M}ـ]+/u', '/[^\p{L}\p{N}]+/u'], ['', ' '], $country);
        $country = Str::lower(trim(str_replace('ة', 'ه', (string) $country)));

        return Str::startsWith($country.' ', array_map(fn (string $name): string => $name.' ', self::NAMES));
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

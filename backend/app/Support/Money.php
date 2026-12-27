<?php

namespace App\Support;

use InvalidArgumentException;

/**
 * Amounts in dollars, counted in whole cents.
 */
final class Money
{
    /** The most that one field of a form takes. */
    public const MAX = '999999999999.99';

    /** @throws InvalidArgumentException for an amount with a part of a cent, so no sum loses it in silence */
    public static function cents(int|float|string|null $amount): int
    {
        $value = trim((string) ($amount ?? '0'));
        if (! preg_match('/^(-?)(\d+)(?:\.(\d{1,2}))?$/', $value, $matches)) {
            throw new InvalidArgumentException('Invalid decimal money value.');
        }
        $cents = ((int) $matches[2] * 100) + (int) str_pad($matches[3] ?? '', 2, '0');

        return ($matches[1] ?? '') === '-' ? -$cents : $cents;
    }

    public static function nearestCents(mixed $amount): int
    {
        return (int) round((float) $amount * 100);
    }

    /** «12.50» */
    public static function text(int $cents): string
    {
        $sign = $cents < 0 ? '-' : '';
        $absolute = abs($cents);

        return $sign.intdiv($absolute, 100).'.'.str_pad((string) ($absolute % 100), 2, '0', STR_PAD_LEFT);
    }

    /** A saved amount as «12.50», whatever the database gives: 12.5, "12.50" or nothing. */
    public static function textOf(int|float|string|null $amount): string
    {
        return self::text(self::cents($amount));
    }

    public static function dollars(int $cents): float
    {
        return round($cents / 100, 2);
    }
}

<?php

namespace App\Support;

/** Amounts, counts, times and other people's words inside a sentence that staff read. */
final class StaffText
{
    /** The Arabic forms of 1, 2, 3 to 10 and 11 to 99, then the form of 0 and whole hundreds, and the English pair. */
    private const COUNTED = [
        'piece' => ['قطعة واحدة', 'قطعتان', 'قطع', 'قطعة', 'قطعة', ['piece', 'pieces']],
        'product' => ['منتج واحد', 'منتجان', 'منتجات', 'منتجاً', 'منتج', ['product', 'products']],
    ];

    /**
     * A dollar amount as the staff screens show it (ADR 0037): `$65`, `$1,234.50`, `−$12.50`.
     * With an explicit sign, an increase reads `+$65`. Emails keep two decimals (OrderInvoiceMail).
     */
    public static function money(int|float|string $amount, bool $explicitSign = false): string
    {
        $cents = (int) round((float) $amount * 100);
        $sign = match (true) {
            $cents < 0 => '−',
            $cents > 0 && $explicitSign => '+',
            default => '',
        };

        return $sign.'$'.number_format(abs($cents) / 100, $cents % 100 === 0 ? 0 : 2);
    }

    /**
     * A count with its noun: «قطعة واحدة», «قطعتان», «3 قطع», «11 قطعة». After a preposition or the noun of an
     * action the dual changes: «العثور على قطعتين». The screens' twin is countWords.mjs.
     */
    public static function count(string $kind, int $count, string $lang = 'ar', bool $afterPreposition = false): string
    {
        [$one, $two, $few, $many, $rest, $english] = self::COUNTED[$kind];
        if ($lang === 'en') {
            return number_format($count).' '.$english[$count === 1 ? 0 : 1];
        }

        $lastTwo = $count % 100;

        return match (true) {
            $count === 1 => $one,
            $count === 2 => $afterPreposition ? preg_replace('/ان$/u', 'ين', $two) : $two,
            $lastTwo >= 3 && $lastTwo <= 10 => number_format($count).' '.$few,
            $lastTwo >= 11 => number_format($count).' '.$many,
            default => number_format($count).' '.$rest,
        };
    }

    /** An `H:i` time on the 12-hour clock, as the staff screens write it: «03:05 م», `03:05 PM`. */
    public static function clock(string $time, string $lang = 'ar'): string
    {
        [$hour, $minute] = explode(':', $time);
        $afternoon = (int) $hour >= 12;

        return sprintf('%02d', (int) $hour % 12 ?: 12).':'.$minute.' '.($lang === 'en' ? ($afternoon ? 'PM' : 'AM') : ($afternoon ? 'م' : 'ص'));
    }

    /** A name, a title or free text in either language, in plain text where no markup works (ADR 0039). */
    public static function name(string $text): string
    {
        return "\u{2068}{$text}\u{2069}";
    }

    /** An order number or another left-to-right code, in plain text where no markup works (ADR 0039). */
    public static function code(string $text): string
    {
        return "\u{2066}{$text}\u{2069}";
    }
}

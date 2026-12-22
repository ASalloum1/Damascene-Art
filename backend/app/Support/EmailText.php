<?php

namespace App\Support;

use Illuminate\Support\HtmlString;

/**
 * A name, address, phone, amount or number inside an email, with its own direction (ADR 0039).
 * Gmail removes `<bdi>` (caniemail.com/features/html-bdi) and nothing says that it keeps
 * dir="auto", so the direction is chosen here and written out on a `<span>`.
 */
final class EmailText
{
    /** The direction of the first letter; a value without letters, such as a phone, is left to right. */
    public static function value(string $text): HtmlString
    {
        $rtl = preg_match('/\p{L}/u', $text, $letter) === 1
            && preg_match('/[\p{Arabic}\p{Hebrew}\p{Syriac}\p{Thaana}]/u', $letter[0]) === 1;

        return new HtmlString('<span dir="'.($rtl ? 'rtl' : 'ltr').'">'.e($text).'</span>');
    }

    /** An amount or a number where no markup works: a subject, or the line an inbox shows. */
    public static function plain(string $text): string
    {
        return "\u{2066}{$text}\u{2069}";
    }
}

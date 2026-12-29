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
    /** @return array{string, string} the side where a line of this email starts, and the one where it ends */
    public static function sides(): array
    {
        return app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    }

    public static function value(string $text): HtmlString
    {
        return new HtmlString('<span dir="'.self::direction($text).'">'.e($text).'</span>');
    }

    /** The title of an email. The store's Latin name keeps its order and stays on one line inside an Arabic one. */
    public static function title(string $text): HtmlString
    {
        $store = e(config('mail.from.name'));

        return new HtmlString('<span dir="'.self::direction($text).'">'
            .str_replace($store, "<span dir=\"ltr\" style=\"white-space:nowrap;\">{$store}</span>", e($text)).'</span>');
    }

    /** Free text of any length, such as a reply that staff wrote. It also lines up by its direction. */
    public static function paragraph(string $text): HtmlString
    {
        $direction = self::direction($text);
        $start = $direction === 'rtl' ? 'right' : 'left';

        return new HtmlString("<p dir=\"{$direction}\" style=\"margin:0 0 10px;text-align:{$start};\">".nl2br(e($text)).'</p>');
    }

    /** An amount or a number where no markup works: a subject, or the line an inbox shows. */
    public static function plain(string $text): string
    {
        return "\u{2066}{$text}\u{2069}";
    }

    /** The direction of the first letter; a text without letters, such as a phone, is left to right. */
    private static function direction(string $text): string
    {
        return preg_match('/\p{L}/u', $text, $letter) === 1
            && preg_match('/[\p{Arabic}\p{Hebrew}\p{Syriac}\p{Thaana}]/u', $letter[0]) === 1 ? 'rtl' : 'ltr';
    }
}

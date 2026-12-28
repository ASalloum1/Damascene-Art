<?php

namespace App\Support;

use App\Models\Product;
use App\Services\search\SearchText;

/**
 * Whether a name or other words can be put on a product (the owner, 2026-12-28): on wood in shell or by laser, on copper
 * and brass too but never in shell, and on painted tile not at all, because it cannot be engraved. No field of a product
 * says what it is made of, so its category and its name say it, in both languages.
 */
final class Lettering
{
    public const ANY = 'any';

    public const NO_SHELL = 'no_shell';

    public const NONE = 'none';

    // The words are folded (SearchText::fold): without «ال», and with ه for ة and ي for ى.
    private const TILE = '/قيشان|خزف|سيراميك|بورسل|\b(?:tiles?|ceramics?|porcelain|faience)\b/u';

    private const METAL = '/نحاس|\b(?:copper|brass)/u';

    /** A wooden box with a brass lock is of wood. */
    private const WOOD = '/خشب|صدف|موزاي|\b(?:wood|shell|mosaic|mother)/u';

    /** «نقش» alone is a pattern, and that can be asked for on tile. */
    private const WORDS = '/\b[وفبل]?(?:[انتي]{0,2}(?:كتب|حفر)(?:لي|لنا|و|وا|ي|ه|ها)?|[انتي]{1,2}نقش(?:لي|لنا|و|وا|ي|ه|ها)?|كتاب[هت]\p{L}*|اسم(?:ي|ه|ها|ك|نا|هم|ين)?|اسما|عبار[هت]\p{L}*|شعار\p{L}*|لو[غجق]و|names?|writ(?:e|ing|ten)|engrav(?:e|ed|ing)|letter(?:s|ing)|initials?|logos?|text)\b/u';

    /** «بدون كتابة», «أزل الاسم» and "without the text" ask for none. */
    private const NO_WORDS = '/\b(?:[وب]?دون|بلا|[انتي]?(?:زل|زيل|شيل|حذف|مسح)(?:و|وا|ي)?|ازاله|without|no|remove|erase)(?: (?:اي|هذه|هذا|a|the|any|this))? \p{L}+(?: (?:او|ولا|or|and|nor) \p{L}+)*/u';

    /** @return self::ANY|self::NO_SHELL|self::NONE */
    public static function on(Product $product): string
    {
        $words = self::folded([$product->name, $product->english_name, $product->category?->name, $product->category?->english_name]);

        return match (true) {
            preg_match(self::TILE, $words) === 1 => self::NONE,
            preg_match(self::METAL, $words) === 1 && preg_match(self::WOOD, $words) !== 1 => self::NO_SHELL,
            default => self::ANY,
        };
    }

    /** Whether a customer's wish asks for words on the product. */
    public static function isWishedIn(string $wish): bool
    {
        return preg_match(self::WORDS, (string) preg_replace(self::NO_WORDS, ' ', self::folded([$wish]))) === 1;
    }

    /** @param  list<string|null>  $texts */
    private static function folded(array $texts): string
    {
        return implode(' ', SearchText::fold(implode(' ', $texts)));
    }
}

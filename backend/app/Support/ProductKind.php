<?php

namespace App\Support;

use App\Models\Category;

/**
 * What kind of product stands in a category: the first word of its Arabic name (ADR 0068). «صواني صدف» and
 * «صواني موزاييك» are both «صواني». Read from the name each time, so a renamed category counts at once.
 */
final class ProductKind
{
    /** Null when there is no category, or no word in its name. */
    public static function of(?Category $category): ?string
    {
        return preg_match('/\p{L}[\p{L}\p{M}]*/u', (string) $category?->name, $word) === 1 ? $word[0] : null;
    }
}

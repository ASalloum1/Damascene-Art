<?php

namespace App\Services\assistant;

use App\Support\StaffText;
use App\Support\Storefront;

/** The sentences that are ours and not a model's (lang/{ar,en}/assistant.php). */
final class Sentences
{
    /** @param  array<string, string>  $values */
    public static function say(string $name, string $language, array $values = []): string
    {
        return trans("assistant.$name", [
            'shop' => Storefront::url('shop'), 'custom' => Storefront::url('custom-order'),
            'contact' => Storefront::url('contact'), 'branches' => Storefront::url('branches'), 'orders' => Storefront::url('orders'),
            ...$values,
        ], $language);
    }

    /** @param  list<FoundProduct>  $lowest  the one with the lowest price of each category */
    public static function lowest(array $lowest, string $language): string
    {
        $each = array_map(fn (FoundProduct $product): string => self::say('lowest_of', $language, [
            'category' => (string) ($language === 'en' ? ($product->categoryEn ?? $product->category) : $product->category),
            'price' => StaffText::money((float) $product->price),
        ]), $lowest);

        return self::say('lowest', $language, ['lowest' => implode(self::say('and_in', $language), $each)]);
    }
}

<?php

namespace App\Services\assistant;

use App\Support\Storefront;

/** The sentences that are ours and not a model's (lang/{ar,en}/assistant.php). */
final class Sentences
{
    /** @param  array<string, string>  $values */
    public static function say(string $name, string $language, array $values = []): string
    {
        return trans("assistant.$name", [
            'shop' => Storefront::url('shop'), 'custom' => Storefront::url('custom-order'),
            'contact' => Storefront::url('contact'), 'branches' => Storefront::url('branches'),
            ...$values,
        ], $language);
    }
}

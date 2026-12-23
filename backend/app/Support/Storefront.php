<?php

namespace App\Support;

/** Addresses on the customer site, for places with no browser request to build them from. */
final class Storefront
{
    /** The page at $path, such as "orders/12", or the home page. */
    public static function url(string $path = ''): string
    {
        $home = rtrim((string) config('app.storefront_url'), '/');

        return $path === '' ? $home : $home.'/'.ltrim($path, '/');
    }
}

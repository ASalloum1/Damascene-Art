<?php

namespace App\Services\customers;

use App\Support\ApiPresenter;
use App\Support\Countries;

/** Reproduce historical shipping charges for the owner preview dataset only. */
class ShippingQuoteService
{
    public function fee(string $shippingType, ?string $country, ?string $city): float
    {
        $type = ApiPresenter::normalizeShippingType($shippingType);
        $rates = (array) config('shipping.destination_rates', []);
        $names = Countries::names()[$country] ?? null;
        $keys = $names ? [$names['en'], $names['ar']] : [$country];
        $destinationRates = [];
        foreach ([$this->normalize($city), '*'] as $place) {
            foreach ($keys as $name) {
                $key = $this->normalize($name).'|'.$place;
                if (isset($rates[$key])) {
                    $destinationRates = $rates[$key];
                    break 2;
                }
            }
        }
        $defaultRates = (array) config('shipping.default_rates', []);

        return round((float) ($destinationRates[$type] ?? $defaultRates[$type] ?? 0), 2);
    }

    private function normalize(?string $value): string
    {
        return mb_strtolower(trim((string) $value));
    }
}

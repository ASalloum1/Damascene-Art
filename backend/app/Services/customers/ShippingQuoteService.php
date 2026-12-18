<?php

namespace App\Services\customers;

use App\Support\ApiPresenter;

/** Reproduce historical shipping charges for the owner preview dataset only. */
class ShippingQuoteService
{
    public function fee(string $shippingType, ?string $country, ?string $city): float
    {
        $type = ApiPresenter::normalizeShippingType($shippingType);
        $rates = (array) config('shipping.destination_rates', []);
        $countryKey = $this->normalize($country).'|*';
        $cityKey = $this->normalize($country).'|'.$this->normalize($city);
        $destinationRates = $rates[$cityKey] ?? $rates[$countryKey] ?? [];
        $defaultRates = (array) config('shipping.default_rates', []);

        return round((float) ($destinationRates[$type] ?? $defaultRates[$type] ?? 0), 2);
    }

    private function normalize(?string $value): string
    {
        return mb_strtolower(trim((string) $value));
    }
}

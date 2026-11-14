<?php

namespace App\Services\customers;

use App\Support\ApiPresenter;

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

    public function defaultFee(string $shippingType): float
    {
        $type = ApiPresenter::normalizeShippingType($shippingType);

        return round((float) config("shipping.default_rates.{$type}", 0), 2);
    }

    private function normalize(?string $value): string
    {
        return mb_strtolower(trim((string) $value));
    }
}

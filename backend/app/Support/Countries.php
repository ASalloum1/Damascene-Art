<?php

namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class Countries
{
    /** @return array<string, array{ar: string, en: string}> */
    public static function names(): array
    {
        return self::list()['countries'];
    }

    /**
     * What an address keeps as its postal code: null in a country that has none, whatever was sent (ADR 0050).
     * An address from before the codes may name its country in words.
     */
    public static function postalCode(?string $country, ?string $postalCode): ?string
    {
        foreach (self::list()['withoutPostalCodes'] as $code) {
            if ($country === $code || in_array($country, self::names()[$code], true)) {
                return null;
            }
        }

        return $postalCode;
    }

    /** @return array{countries: array<string, array{ar: string, en: string}>, withoutPostalCodes: list<string>} */
    private static function list(): array
    {
        static $list;

        return $list ??= json_decode(file_get_contents(resource_path('countries.json')), true, flags: JSON_THROW_ON_ERROR);
    }

    public static function rules(string $presence = 'required'): array
    {
        return ['bail', $presence, 'string', Rule::in(array_keys(self::names()))];
    }

    public static function messages(Request $request): array
    {
        $message = $request->getPreferredLanguage(['en', 'ar']) === 'ar'
            ? 'اختر بلداً من القائمة.'
            : 'Choose a country from the list.';

        return ['country.*' => $message];
    }
}

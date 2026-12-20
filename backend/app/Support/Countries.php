<?php

namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class Countries
{
    /** @return array<string, array{ar: string, en: string}> */
    public static function names(): array
    {
        static $names;

        return $names ??= json_decode(file_get_contents(resource_path('countries.json')), true, flags: JSON_THROW_ON_ERROR)['countries'];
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

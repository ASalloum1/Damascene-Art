<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * «غير مصنف» is the fixed bucket for products without a category, never a stored category.
 */
class NotUncategorizedName implements ValidationRule
{
    public const NAMES = ['غير مصنف', 'uncategorized'];

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (is_string($value) && in_array(mb_strtolower(trim($value)), self::NAMES, true)) {
            $fail('The :attribute is reserved for products without a category.');
        }
    }
}

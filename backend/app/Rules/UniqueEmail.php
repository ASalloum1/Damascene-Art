<?php

namespace App\Rules;

use App\Models\User;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * No other account has this email in any letter case. `unique:users,email` compares letter case and
 * sign-in does not, so a second account could lock the first one out.
 */
class UniqueEmail implements ValidationRule
{
    /** @param  int|null  $except  the account that is being edited */
    public function __construct(private readonly ?int $except = null) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (is_string($value) && User::whoseEmailIs($value)->whereKeyNot($this->except)->exists()) {
            $fail('validation.unique')->translate();
        }
    }
}

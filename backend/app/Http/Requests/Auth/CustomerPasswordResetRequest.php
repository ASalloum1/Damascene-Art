<?php

namespace App\Http\Requests\Auth;

/** The link is not a field of the form: CustomerPasswordResetController answers for it. */
class CustomerPasswordResetRequest extends CustomerAccountRequest
{
    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return ['password' => self::NEW_PASSWORD];
    }
}

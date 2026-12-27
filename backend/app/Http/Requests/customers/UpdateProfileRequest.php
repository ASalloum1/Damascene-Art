<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\Auth\CustomerAccountRequest;

class UpdateProfileRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'first_name' => ['sometimes', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
            'last_name' => ['sometimes', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
            'email' => ['sometimes', ...CustomerAccountRequest::EMAIL],
            'phone' => ['sometimes', 'nullable', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
            'address' => ['sometimes', 'nullable', 'string', CustomerAccountRequest::NO_NUL_BYTE],
        ];
    }
}

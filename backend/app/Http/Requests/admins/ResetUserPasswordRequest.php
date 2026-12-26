<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\Auth\CustomerAccountRequest;

class ResetUserPasswordRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'password' => CustomerAccountRequest::NEW_PASSWORD,
        ];
    }
}

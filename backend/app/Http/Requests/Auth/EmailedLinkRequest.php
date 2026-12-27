<?php

namespace App\Http\Requests\Auth;

use App\Http\Requests\ApiFormRequest;

class EmailedLinkRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return ['email' => CustomerAccountRequest::EMAIL];
    }
}

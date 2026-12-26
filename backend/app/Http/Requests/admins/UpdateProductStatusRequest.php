<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class UpdateProductStatusRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', 'max:255'],
        ];
    }
}

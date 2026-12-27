<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class ActiveStatusRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', 'in:active,disabled'],
        ];
    }
}

<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class UpdateWarehouseAllowanceRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'quantity' => ['required', 'integer', 'min:0'],
        ];
    }
}

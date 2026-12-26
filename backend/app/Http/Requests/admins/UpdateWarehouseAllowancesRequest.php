<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class UpdateWarehouseAllowancesRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'grants' => ['required', 'array', 'list', 'min:1', 'max:500'],
            'grants.*.product_id' => ['required', 'integer', 'distinct'],
            'grants.*.quantity' => ['required', 'integer', 'min:0'],
        ];
    }
}

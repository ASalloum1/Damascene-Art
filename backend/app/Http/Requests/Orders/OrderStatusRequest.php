<?php

namespace App\Http\Requests\Orders;

use App\Http\Requests\ApiFormRequest;

class OrderStatusRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', 'max:255'],
        ];
    }
}

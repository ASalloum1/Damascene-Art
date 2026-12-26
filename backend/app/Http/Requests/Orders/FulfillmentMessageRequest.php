<?php

namespace App\Http\Requests\Orders;

use App\Http\Requests\ApiFormRequest;

class FulfillmentMessageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'body' => ['required', 'string', 'max:2000'],
        ];
    }
}

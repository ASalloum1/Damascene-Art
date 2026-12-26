<?php

namespace App\Http\Requests\Orders;

use App\Http\Requests\ApiFormRequest;

class SendOrderFulfillmentMessageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'body' => ['required', 'string', 'max:2000'],
        ];
    }
}

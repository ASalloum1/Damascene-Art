<?php

namespace App\Http\Requests\Messaging;

use App\Http\Requests\ApiFormRequest;

class SendFulfillmentMessageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'body' => ['required', 'string', 'max:5000'],
        ];
    }
}

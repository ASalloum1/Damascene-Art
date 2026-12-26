<?php

namespace App\Http\Requests\Messaging;

use App\Http\Requests\ApiFormRequest;

class MessageStatusRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', 'max:255'],
            'reply' => ['nullable', 'string'],
        ];
    }
}

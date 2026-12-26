<?php

namespace App\Http\Requests\Messaging;

use App\Http\Requests\ApiFormRequest;

class DirectMessageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'body' => ['nullable', 'string', 'max:5000'],
            'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
        ];
    }
}

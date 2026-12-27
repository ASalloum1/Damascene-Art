<?php

namespace App\Http\Requests\Messaging;

use App\Http\Requests\ApiFormRequest;
use App\Support\SupportConversationRules;

class SupportMessageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'body' => ['nullable', 'string', 'max:'.SupportConversationRules::BODY_MAX],
            'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
        ];
    }
}

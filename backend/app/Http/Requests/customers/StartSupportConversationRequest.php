<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use App\Support\SupportConversationRules;

class StartSupportConversationRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'subject' => ['required', 'string', 'max:'.SupportConversationRules::SUBJECT_MAX],
            'body' => ['nullable', 'string', 'max:'.SupportConversationRules::BODY_MAX],
            'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
            'linked_type' => ['nullable', 'string', 'in:order,return_request,special_order'],
            'linked_id' => ['nullable', 'integer', 'min:1'],
        ];
    }
}

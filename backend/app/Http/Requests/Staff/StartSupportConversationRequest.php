<?php

namespace App\Http\Requests\Staff;

use App\Http\Requests\ApiFormRequest;
use App\Support\SupportConversationRules;

class StartSupportConversationRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'customer_user_id' => ['required', 'integer', 'min:1'],
            // A conversation about a custom order or a wholesale request is named by the server (#262).
            'subject' => ['required_unless:linked_type,special_order', 'nullable', 'string', 'max:'.SupportConversationRules::SUBJECT_MAX],
            'body' => ['nullable', 'string', 'max:'.SupportConversationRules::BODY_MAX],
            'image' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
            // Staff may also link the review a conversation is about (#96); customers may not.
            'linked_type' => ['nullable', 'string', 'in:order,return_request,special_order,product_review,store_rating'],
            'linked_id' => ['nullable', 'integer', 'min:1'],
        ];
    }
}

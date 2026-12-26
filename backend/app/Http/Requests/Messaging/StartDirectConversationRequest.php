<?php

namespace App\Http\Requests\Messaging;

use App\Http\Requests\ApiFormRequest;

class StartDirectConversationRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'recipient_user_id' => ['required', 'integer', 'min:1'],
        ];
    }
}

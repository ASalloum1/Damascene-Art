<?php

namespace App\Http\Requests\Staff;

use App\Http\Requests\ApiFormRequest;

class ClaimConversationRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'takeover' => ['nullable', 'boolean'],
        ];
    }
}

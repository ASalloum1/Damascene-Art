<?php

namespace App\Http\Requests\Staff;

use App\Http\Requests\ApiFormRequest;

class ConversationStatusRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', 'in:open,closed'],
        ];
    }
}

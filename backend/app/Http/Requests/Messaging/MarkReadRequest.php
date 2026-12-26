<?php

namespace App\Http\Requests\Messaging;

use App\Http\Requests\ApiFormRequest;

class MarkReadRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'last_read_message_id' => ['nullable', 'integer', 'min:1'],
        ];
    }
}

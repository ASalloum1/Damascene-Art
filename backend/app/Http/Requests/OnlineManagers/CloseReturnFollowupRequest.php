<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;

class CloseReturnFollowupRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}

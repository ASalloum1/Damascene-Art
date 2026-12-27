<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class UpdateRestockLineRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'idempotency_key' => ['required', 'string', 'max:120'],
            'reason' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ];
    }
}

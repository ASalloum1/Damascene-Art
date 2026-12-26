<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class ReleaseShortfallRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
            'reason' => ['required', 'string', 'max:1000'],
            'idempotency_key' => ['required', 'string', 'max:120'],
        ];
    }
}

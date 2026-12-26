<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class AllocateRestockLineRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'source_store_id' => ['required', 'integer', 'exists:stores,id'],
            'quantity' => ['required', 'integer', 'min:1'],
            'idempotency_key' => ['required', 'string', 'max:120'],
        ];
    }
}

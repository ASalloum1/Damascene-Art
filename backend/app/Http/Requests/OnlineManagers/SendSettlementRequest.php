<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;

class SendSettlementRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'branch_store_id' => ['required', 'integer', 'min:1', 'exists:stores,id'],
            'amount' => ['required', 'numeric', 'min:0.01', 'decimal:0,2'],
            'idempotency_key' => ['required', 'string', 'max:120'],
        ];
    }
}

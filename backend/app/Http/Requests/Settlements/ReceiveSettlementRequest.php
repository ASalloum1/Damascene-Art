<?php

namespace App\Http\Requests\Settlements;

use App\Http\Requests\ApiFormRequest;

class ReceiveSettlementRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'min:0', 'decimal:0,2'],
            'idempotency_key' => ['required', 'string', 'max:120'],
        ];
    }
}

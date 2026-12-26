<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class ReverseTreasuryMovementRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'movement_id' => ['required', 'integer', 'min:1', 'exists:treasury_movements,id'],
            'store_expected_balance' => ['sometimes', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
            'management_expected_balance' => ['sometimes', 'numeric', 'min:0', 'max:999999999999.99', 'decimal:0,2'],
            'reason' => ['required', 'string', 'min:1', 'max:1000'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
        ];
    }
}

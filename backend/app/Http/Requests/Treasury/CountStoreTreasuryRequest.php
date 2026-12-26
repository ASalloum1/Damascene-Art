<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class CountStoreTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'store_id' => ['required', 'integer', 'min:1'],
            'actual_amount' => ['required', 'numeric', 'min:0', 'max:999999999999.99', 'decimal:0,2'],
            'expected_balance' => ['required', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
        ];
    }
}

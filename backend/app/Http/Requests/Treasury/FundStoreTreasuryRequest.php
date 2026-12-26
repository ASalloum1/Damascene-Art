<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class FundStoreTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'store_id' => ['required', 'integer', 'min:1', 'exists:stores,id'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999999.99', 'decimal:0,2'],
            'management_expected_balance' => ['required', 'numeric', 'min:0', 'max:999999999999.99', 'decimal:0,2'],
            'store_expected_balance' => ['required', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
            'note' => ['sometimes', 'nullable', 'string', 'max:500'],
        ];
    }
}

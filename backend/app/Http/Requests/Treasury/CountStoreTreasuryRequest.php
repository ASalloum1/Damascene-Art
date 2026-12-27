<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;
use App\Support\Money;

class CountStoreTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'store_id' => ['required', 'integer', 'min:1'],
            'actual_amount' => ['required', 'numeric', 'min:0', 'max:'.Money::MAX, 'decimal:0,2'],
            'expected_balance' => ['required', 'numeric', 'min:-'.Money::MAX, 'max:'.Money::MAX, 'decimal:0,2'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
        ];
    }
}

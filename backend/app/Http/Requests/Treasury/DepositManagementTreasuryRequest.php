<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;
use App\Support\Money;

class DepositManagementTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'gt:0', 'max:'.Money::MAX, 'decimal:0,2'],
            'expected_balance' => ['required', 'numeric', 'min:0', 'max:'.Money::MAX, 'decimal:0,2'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
            'note' => ['required', 'string', 'min:1', 'max:500'],
        ];
    }
}

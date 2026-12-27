<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;
use App\Support\Money;

class CountOwnTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'actual_amount' => ['required', 'numeric', 'min:0', 'max:'.Money::MAX, 'decimal:0,2'],
            'expected_balance' => ['required', 'numeric', 'min:-'.Money::MAX, 'max:'.Money::MAX, 'decimal:0,2'],
        ];
    }
}

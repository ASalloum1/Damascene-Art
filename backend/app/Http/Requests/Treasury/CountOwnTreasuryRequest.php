<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class CountOwnTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'actual_amount' => ['required', 'numeric', 'min:0', 'max:999999999999.99', 'decimal:0,2'],
            'expected_balance' => ['required', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
        ];
    }
}

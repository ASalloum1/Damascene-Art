<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;
use App\Support\Money;

class AdjustTreasuryVarianceRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'count_id' => ['required', 'integer', 'min:1', 'exists:treasury_cash_counts,id'],
            'expected_balance' => ['required', 'numeric', 'min:-'.Money::MAX, 'max:'.Money::MAX, 'decimal:0,2'],
            'reason' => ['required', 'string', 'min:1', 'max:1000'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
        ];
    }
}

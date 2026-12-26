<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class AdjustTreasuryVarianceRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'count_id' => ['required', 'integer', 'min:1', 'exists:treasury_cash_counts,id'],
            'expected_balance' => ['required', 'numeric', 'min:-999999999999.99', 'max:999999999999.99', 'decimal:0,2'],
            'reason' => ['required', 'string', 'min:1', 'max:1000'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
        ];
    }
}

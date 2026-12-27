<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;
use App\Support\Money;

class WithdrawTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'store_id' => ['required', 'integer', 'min:1'],
            'mode' => ['required', 'in:full,partial'],
            'amount' => ['required_if:mode,partial', 'prohibited_unless:mode,partial', 'numeric', 'gt:0', 'max:'.Money::MAX, 'decimal:0,2'],
            'expected_balance' => ['required', 'numeric', 'min:-'.Money::MAX, 'max:'.Money::MAX, 'decimal:0,2'],
            'cash_count_id' => ['sometimes', 'nullable', 'integer', 'min:1', 'exists:treasury_cash_counts,id'],
            'actual_amount' => ['prohibited'],
            'idempotency_key' => ['required', 'string', 'min:1', 'max:120'],
            'note' => ['sometimes', 'nullable', 'string', 'max:500'],
        ];
    }
}

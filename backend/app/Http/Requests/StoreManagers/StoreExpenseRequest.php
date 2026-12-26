<?php

namespace App\Http\Requests\StoreManagers;

use App\Support\Money;

class StoreExpenseRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'request_key' => ['required', 'uuid'],
            'description' => ['required', 'string', 'max:255'],
            'category' => ['required', 'in:supplies,staff,transport,misc'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:'.Money::MAX, 'decimal:0,2'],
        ];
    }
}

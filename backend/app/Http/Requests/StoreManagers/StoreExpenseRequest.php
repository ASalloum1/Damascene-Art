<?php

namespace App\Http\Requests\StoreManagers;

class StoreExpenseRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'request_key' => ['required', 'uuid'],
            'description' => ['required', 'string', 'max:255'],
            'category' => ['required', 'in:supplies,staff,transport,misc'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
        ];
    }
}

<?php

namespace App\Http\Requests\StoreManagers;

use App\Support\Money;

class StoreVendorDiscountRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'request_key' => ['required', 'uuid'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:'.Money::MAX, 'decimal:0,2'],
            'reason' => ['required', 'string', 'max:10000'],
        ];
    }
}

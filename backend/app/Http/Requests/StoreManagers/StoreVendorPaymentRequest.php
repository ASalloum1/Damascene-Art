<?php

namespace App\Http\Requests\StoreManagers;

use App\Support\Money;

class StoreVendorPaymentRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'request_key' => ['required', 'uuid'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:'.Money::MAX, 'decimal:0,2'],
            'note' => ['nullable', 'string', 'max:10000'],
        ];
    }
}

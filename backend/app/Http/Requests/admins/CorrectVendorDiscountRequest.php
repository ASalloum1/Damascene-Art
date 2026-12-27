<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Support\Money;

class CorrectVendorDiscountRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'min:0.01', 'max:'.Money::MAX, 'decimal:0,2'],
            'discount_reason' => ['required', 'string', 'max:10000'],
            'reason' => ['required', 'string', 'max:10000'],
        ];
    }
}

<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class CorrectVendorDiscountRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999999.99', 'decimal:0,2'],
            'discount_reason' => ['required', 'string', 'max:10000'],
            'reason' => ['required', 'string', 'max:10000'],
        ];
    }
}

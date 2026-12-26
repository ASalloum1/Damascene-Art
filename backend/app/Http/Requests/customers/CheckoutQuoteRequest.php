<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;

class CheckoutQuoteRequest extends ApiFormRequest
{
    public const SHIPPING_RULES = [
        'shipping_type' => ['required', 'string', 'in:standard'],
        'wrapping_type' => ['missing'],
    ];

    public function rules(): array
    {
        return [
            'address_id' => ['required', 'integer', 'exists:addresses,id'],
            ...self::SHIPPING_RULES,
        ];
    }
}

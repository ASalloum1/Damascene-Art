<?php

namespace App\Http\Requests;

use App\Models\OrderRefusal;
use App\Models\OrderRefusalUnit;

class ReceiveRefusedParcelRequest extends ApiFormRequest
{
    public static function courierPaidRules(): array
    {
        return ['bail', 'required', 'numeric', 'max:'.OrderRefusal::COURIER_PAID_MAX, 'regex:/^[0-9]+(?:\.[0-9]{1,2})?$/D'];
    }

    public function rules(): array
    {
        return [
            'courier_paid' => self::courierPaidRules(),
            'units' => ['required', 'array', 'min:1'],
            'units.*.product_cart_id' => ['required', 'integer'],
            'units.*.unit_ordinal' => ['required', 'integer', 'min:1'],
            'units.*.condition' => ['required', 'string', 'in:'.implode(',', OrderRefusalUnit::CONDITIONS)],
            'units.*.note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        $invalid = 'Enter a USD amount from 0 to '.OrderRefusal::COURIER_PAID_MAX.' with up to two decimal places.';

        return [
            'courier_paid.required' => 'Enter the amount paid to the courier, or 0 if you paid nothing.',
            'courier_paid.numeric' => $invalid,
            'courier_paid.max' => $invalid,
            'courier_paid.regex' => $invalid,
        ];
    }
}

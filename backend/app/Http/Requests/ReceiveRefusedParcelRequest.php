<?php

namespace App\Http\Requests;

use App\Models\OrderRefusal;
use App\Models\OrderRefusalUnit;

class ReceiveRefusedParcelRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'courier_paid' => ['bail', 'required', 'numeric', 'max:'.OrderRefusal::COURIER_PAID_MAX, 'regex:/^[0-9]+(?:\.[0-9]{1,2})?$/D'],
            'units' => ['required', 'array', 'min:1'],
            'units.*.product_cart_id' => ['required', 'integer'],
            'units.*.unit_ordinal' => ['required', 'integer', 'min:1'],
            'units.*.condition' => ['required', 'string', 'in:'.implode(',', OrderRefusalUnit::CONDITIONS)],
            'units.*.note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        $english = $this->getPreferredLanguage(['ar', 'en']) === 'en';
        $invalid = $english
            ? 'Enter a USD amount from 0 to '.OrderRefusal::COURIER_PAID_MAX.' with up to two decimal places.'
            : 'أدخل مبلغاً بالدولار بين 0 و'.OrderRefusal::COURIER_PAID_MAX.' بمنزلتين عشريتين على الأكثر.';

        return [
            'courier_paid.required' => $english
                ? 'Enter the amount paid to the courier, or 0 if you paid nothing.'
                : 'أدخل المبلغ المدفوع للمندوب، أو 0 إذا لم تدفع شيئاً.',
            'courier_paid.numeric' => $invalid,
            'courier_paid.regex' => $invalid,
        ];
    }
}

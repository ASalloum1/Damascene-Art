<?php

namespace App\Http\Requests;

use App\Models\OrderRefusalUnit;
use Illuminate\Foundation\Http\FormRequest;

class ReceiveRefusedParcelRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'courier_paid' => ['bail', 'required', 'numeric', 'regex:/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/D'],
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
            ? 'Enter a USD amount from 0 to 999999999999.99 with up to two decimal places.'
            : 'أدخل مبلغاً بالدولار بين 0 و999999999999.99 بمنزلتين عشريتين على الأكثر.';

        return [
            'courier_paid.required' => $english
                ? 'Enter the amount paid to the courier, or 0 if you paid nothing.'
                : 'أدخل المبلغ المدفوع للمندوب، أو 0 إذا لم تدفع شيئاً.',
            'courier_paid.numeric' => $invalid,
            'courier_paid.regex' => $invalid,
        ];
    }
}

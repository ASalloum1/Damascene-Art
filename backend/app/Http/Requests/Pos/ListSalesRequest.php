<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

class ListSalesRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            /** The number on the receipt, such as `POS-12`. Without it the answer is the latest sales. */
            'invoice' => ['sometimes', 'required', 'string', 'regex:/^POS-[0-9]{1,19}$/i'],
        ];
    }
}

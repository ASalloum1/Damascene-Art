<?php

namespace App\Http\Requests\SpecialRequests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AdvanceOrderRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'string', Rule::in(['shipped', 'completed'])],
            'amount' => ['exclude_unless:status,completed', 'required', ...SendPriceRequest::MONEY],
        ];
    }
}

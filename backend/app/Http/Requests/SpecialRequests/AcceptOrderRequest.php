<?php

namespace App\Http\Requests\SpecialRequests;

use Illuminate\Foundation\Http\FormRequest;

class AcceptOrderRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'price' => ['required', ...SendPriceRequest::MONEY],
        ];
    }
}

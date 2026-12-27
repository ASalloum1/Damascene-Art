<?php

namespace App\Http\Requests\SpecialRequests;

use Illuminate\Foundation\Http\FormRequest;

class CloseInquiryRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:'.StopOrderRequest::NOTE_MAX],
        ];
    }
}

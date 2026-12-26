<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

class PhoneScanRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'request_id' => ['required', 'uuid'],
            'code' => ['required', 'string', 'regex:/^QR-DA-[0-9]{3,}$/i', 'max:100'],
        ];
    }
}

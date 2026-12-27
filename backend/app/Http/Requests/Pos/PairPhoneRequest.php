<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

class PairPhoneRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'code' => ['required', 'string', 'size:64'],
            'label' => ['required', 'string', 'max:80'],
            'device_name' => ['nullable', 'string', 'max:80'],
        ];
    }
}

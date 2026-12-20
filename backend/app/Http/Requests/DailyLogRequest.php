<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class DailyLogRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'date' => ['sometimes', 'required', 'string', 'date_format:Y-m-d'],
            'store_id' => ['sometimes', 'required', 'integer', 'min:1', 'exists:stores,id'],
        ];
    }
}

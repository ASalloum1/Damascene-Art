<?php

namespace App\Http\Requests;

class DailyLogRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'date' => ['sometimes', 'required', 'string', 'date_format:Y-m-d'],
            'store_id' => ['sometimes', 'required', 'integer', 'min:1', 'exists:stores,id'],
        ];
    }
}

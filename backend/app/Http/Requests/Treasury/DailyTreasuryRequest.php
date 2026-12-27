<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class DailyTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'date' => ['sometimes', 'date_format:Y-m-d'],
            'store_id' => ['sometimes', 'integer', 'min:1', 'exists:stores,id'],
        ];
    }
}

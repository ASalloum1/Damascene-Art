<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class ListTreasuryCountsRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'from' => ['sometimes', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
            'store_id' => ['sometimes', 'integer', 'min:1', 'exists:stores,id'],
        ];
    }
}

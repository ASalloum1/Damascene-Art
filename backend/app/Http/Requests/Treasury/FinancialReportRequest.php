<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;

class FinancialReportRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'from' => ['required_with:to', 'date_format:Y-m-d'],
            'to' => ['required_with:from', 'date_format:Y-m-d', 'after_or_equal:from'],
            'store_id' => ['sometimes', 'integer', 'min:1', 'exists:stores,id'],
        ];
    }
}

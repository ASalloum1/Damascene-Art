<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class RestockComparisonRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'days' => ['sometimes', 'integer', 'in:7,30,90'],
        ];
    }
}

<?php

namespace App\Http\Requests\Orders;

use App\Http\Requests\ApiFormRequest;

class ReportShortageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}

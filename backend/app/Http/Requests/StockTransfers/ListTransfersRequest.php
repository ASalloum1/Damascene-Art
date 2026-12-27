<?php

namespace App\Http\Requests\StockTransfers;

use App\Http\Requests\ApiFormRequest;

class ListTransfersRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            /** `1`: `transfers` holds only the ones that still go on. The finished ones come from `transfers/finished`. */
            'open' => ['sometimes', 'boolean'],
        ];
    }
}

<?php

namespace App\Http\Requests\StockTransfers;

use App\Http\Requests\ApiFormRequest;

class ListFinishedTransfersRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            /** How many transfers the page has, the latest first. 25 when it is left out. */
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
            /** `next_cursor` of the page before this one. */
            'cursor' => ['sometimes', 'integer', 'min:1'],
            /** Every word stands in the product, its code, the number of the transfer or of its request, or a place. */
            'q' => ['sometimes', 'nullable', 'string', 'max:200'],
            /** Only the transfer with this id. */
            'transfer' => ['sometimes', 'integer', 'min:1'],
        ];
    }
}

<?php

namespace App\Http\Requests\StockTransfers;

use App\Http\Requests\ApiFormRequest;

class TransferQuantityRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'quantity' => ['required', 'integer', 'min:1'],
            'idempotency_key' => ['required', 'string', 'max:120'],
        ];
    }
}

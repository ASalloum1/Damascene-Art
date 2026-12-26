<?php

namespace App\Http\Requests\StockTransfers;

use App\Http\Requests\ApiFormRequest;

class ResolveLostTransferRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'quantity' => ['required', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'max:2000'],
            'idempotency_key' => ['required', 'string', 'max:120'],
        ];
    }
}

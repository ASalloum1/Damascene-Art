<?php

namespace App\Http\Requests\StockTransfers;

use App\Http\Requests\ApiFormRequest;

class ConfirmTransferStepRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'idempotency_key' => ['required', 'string', 'max:120'],
        ];
    }
}

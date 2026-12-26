<?php

namespace App\Http\Requests\StockTransfers;

use App\Http\Requests\ApiFormRequest;

class StoreBranchTransferRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'to_store_id' => ['required', 'integer', 'exists:stores,id'],
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'quantity' => ['required', 'integer', 'min:1'],
        ];
    }
}

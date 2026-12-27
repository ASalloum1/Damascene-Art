<?php

namespace App\Http\Requests\StoreManagers;

class SearchPosProductsRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'search' => ['sometimes', 'required', 'string', 'max:100'],
            /** Fifty products each. `total` says how many there are. */
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'],
        ];
    }
}

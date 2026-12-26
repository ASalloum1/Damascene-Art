<?php

namespace App\Http\Requests\StoreManagers;

class SearchPosProductsRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'search' => ['sometimes', 'required', 'string', 'max:100'],
        ];
    }
}

<?php

namespace App\Http\Requests\StoreManagers;

class LookupReturnOrderRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'order_number' => ['required', 'string', 'max:255'],
        ];
    }
}

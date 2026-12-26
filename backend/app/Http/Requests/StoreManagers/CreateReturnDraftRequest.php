<?php

namespace App\Http\Requests\StoreManagers;

class CreateReturnDraftRequest extends ReturnDraftRequest
{
    public function rules(): array
    {
        return [
            'order_number' => ['required', 'string', 'max:255'],
            'return_request_id' => ['nullable', 'integer', 'min:1'],
            ...$this->itemRules(),
        ];
    }
}

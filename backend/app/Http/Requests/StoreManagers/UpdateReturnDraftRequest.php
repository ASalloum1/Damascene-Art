<?php

namespace App\Http\Requests\StoreManagers;

class UpdateReturnDraftRequest extends ReturnDraftRequest
{
    public function rules(): array
    {
        return [
            'preview_fingerprint' => ['required', 'string', 'size:64'],
            ...$this->itemRules(),
        ];
    }
}

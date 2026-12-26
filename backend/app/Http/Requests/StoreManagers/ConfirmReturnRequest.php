<?php

namespace App\Http\Requests\StoreManagers;

class ConfirmReturnRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'actual_paid' => ReturnDraftRequest::REFUND_AMOUNT,
            'preview_fingerprint' => ['sometimes', 'string', 'size:64'],
            'items' => ['prohibited'],
        ];
    }
}

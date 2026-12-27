<?php

namespace App\Http\Requests\StoreManagers;

class ReceiveRepairRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}

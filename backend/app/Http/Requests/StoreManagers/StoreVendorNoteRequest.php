<?php

namespace App\Http\Requests\StoreManagers;

class StoreVendorNoteRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'request_key' => ['required', 'uuid'],
            'body' => ['required', 'string', 'max:10000'],
        ];
    }
}

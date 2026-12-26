<?php

namespace App\Http\Requests\StoreManagers;

class UpdateVendorInvoiceStatusRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'status' => ['required', 'in:open,on_hold,closed'],
            'hold_reason' => ['required_if:status,on_hold', 'nullable', 'string', 'max:10000'],
        ];
    }
}

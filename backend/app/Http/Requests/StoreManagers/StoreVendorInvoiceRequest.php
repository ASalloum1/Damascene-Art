<?php

namespace App\Http\Requests\StoreManagers;

use App\Support\Money;

class StoreVendorInvoiceRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'request_key' => ['required', 'uuid'],
            'vendor_name' => ['required', 'string', 'max:255'],
            'total_amount' => ['required', 'numeric', 'min:0.01', 'max:'.Money::MAX, 'decimal:0,2'],
            'received_note' => ['nullable', 'string', 'max:10000'],
        ];
    }
}

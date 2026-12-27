<?php

namespace App\Http\Requests\StoreManagers;

class ClassifyDamagedStockRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'quantity' => ['required', 'integer', 'min:1', 'max:100'],
            'reason' => ['required', 'in:in_store_damage,handling_damage,other'],
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}

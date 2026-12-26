<?php

namespace App\Http\Requests\admins;

use App\Models\Store;

class CreateStoreRequest extends BranchDetailsRequest
{
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'manager_id' => ['required', 'integer', 'exists:store_managers,id'],
            ...$this->visitRules(Store::DEFAULT_HOURS),
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:255'],
            'landline' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string'],
            'status' => ['required', 'string', 'in:active,disabled'],
        ];
    }
}

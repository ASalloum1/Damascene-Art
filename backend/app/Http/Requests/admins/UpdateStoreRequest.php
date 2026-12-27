<?php

namespace App\Http\Requests\admins;

use App\Models\Store;

class UpdateStoreRequest extends BranchDetailsRequest
{
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string'],
            'manager_id' => ['sometimes', 'integer', 'exists:store_managers,id'],
            ...$this->visitRules($this->storedHours()),
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
            'landline' => ['sometimes', 'nullable', 'string', 'max:255'],
            'address' => ['sometimes', 'nullable', 'string'],
            'status' => ['sometimes', 'string', 'in:active,disabled'],
        ];
    }

    /** A missing branch keeps the defaults here; the service then answers 404. */
    private function storedHours(): array
    {
        return Store::query()->where('kind', 'physical')->find((int) $this->route('store'))?->openingHours() ?? Store::DEFAULT_HOURS;
    }
}

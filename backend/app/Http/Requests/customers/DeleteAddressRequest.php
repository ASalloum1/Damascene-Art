<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Contracts\Validation\ValidationRule;

class DeleteAddressRequest extends ApiFormRequest
{
    protected function prepareForValidation(): void
    {
        if ($this->filled('id') && ! $this->filled('address_id')) {
            $this->merge([
                'address_id' => $this->input('id'),
            ]);
        }
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'address_id' => ['required', 'integer', 'exists:addresses,id'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'address_id.required' => 'The address id field is required.',
            'address_id.exists' => 'The selected address does not exist.',
        ];
    }
}

<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Rules\UniqueEmail;
use Illuminate\Contracts\Validation\ValidationRule;

class CreateStoreManagerRequest extends ApiFormRequest
{
    protected function prepareForValidation(): void
    {
        $name = trim((string) $this->input('name', ''));

        if ($name === '') {
            return;
        }

        $nameParts = preg_split('/\s+/', $name, 2) ?: [];

        $this->merge([
            'first_name' => $this->input('first_name', $nameParts[0] ?? ''),
            'last_name' => $this->input('last_name', $nameParts[1] ?? ''),
        ]);
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', new UniqueEmail],
            'password' => CustomerAccountRequest::NEW_PASSWORD,
            'address' => ['required', 'string'],
            'status' => ['required', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'first_name.required' => 'The first name field is required.',
            'last_name.required' => 'The last name field is required.',
            'phone.required' => 'The phone field is required.',
            'address.required' => 'The address field is required.',
            'status.required' => 'The status field is required.',
            'password.confirmed' => 'The password confirmation does not match.',
        ];
    }
}

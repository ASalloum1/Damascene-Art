<?php

namespace App\Http\Requests\Auth;

use Illuminate\Contracts\Validation\ValidationRule;

class CustomerRegisterRequest extends CustomerAccountRequest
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
            'first_name' => ['required', 'string', self::NO_NUL_BYTE, 'max:255'],
            'last_name' => ['required', 'string', self::NO_NUL_BYTE, 'max:255'],
            'phone' => ['required', 'string', self::NO_NUL_BYTE, 'max:255'],
            'email' => self::EMAIL,
            'password' => self::NEW_PASSWORD,
            'address' => ['required', 'string', self::NO_NUL_BYTE],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            ...parent::messages(),
            'first_name.required' => 'The first name field is required.',
            'last_name.required' => 'The last name field is required.',
            'phone.required' => 'The phone field is required.',
            'address.required' => 'The address field is required.',
        ];
    }
}

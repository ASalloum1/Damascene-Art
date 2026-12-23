<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Support\Countries;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

class StoreAddressRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->filled('zipCode') && ! $this->filled('zip_code')) {
            $this->merge([
                'zip_code' => $this->input('zipCode'),
            ]);
        }
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'country' => Countries::rules(),
            'street' => ['required', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
            'city' => ['required', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
            'zip_code' => ['required', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            ...Countries::messages($this),
            'street.required' => 'The street field is required.',
            'city.required' => 'The city field is required.',
            'zip_code.required' => 'The zip code field is required.',
        ];
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'message' => 'Validation failed.',
            'errors' => $validator->errors(),
        ], 422));
    }
}

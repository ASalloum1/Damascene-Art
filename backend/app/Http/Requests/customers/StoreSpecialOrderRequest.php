<?php

namespace App\Http\Requests\customers;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

class StoreSpecialOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->filled('budget') && ! $this->filled('pudget')) {
            $this->merge([
                'pudget' => $this->input('budget'),
            ]);
        }
    }

    /**
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'category' => ['required', 'string', 'max:255'],
            'variants' => ['required', 'string'],
            'pudget' => ['required', 'numeric', 'min:0'],
            'description' => ['required', 'string'],
            'store_id' => ['nullable', 'integer', 'exists:stores,id'],
            'photo' => ['nullable'],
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

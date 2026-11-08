<?php

namespace App\Http\Requests\customers;

use Illuminate\Contracts\Validation\ValidationRule;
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
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'category' => ['required', 'string', 'max:255'],
            // Optional: the form labels it as preferences, and the description
            // field already carries the required details of the piece.
            'variants' => ['nullable', 'string'],
            'pudget' => ['required', 'numeric', 'min:0'],
            'description' => ['required', 'string'],
            'store_id' => ['nullable', 'integer', 'exists:stores,id'],
            // Reference image, sent as multipart/form-data. 2 MB matches PHP's
            // default upload_max_filesize, so larger files fail here with 422.
            'photo' => ['nullable', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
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

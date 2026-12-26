<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

class GetProductsByCategoryRequest extends ApiFormRequest
{
    protected function prepareForValidation(): void
    {
        if ($this->filled('id') && ! $this->filled('category_id')) {
            $this->merge([
                'category_id' => $this->input('id'),
            ]);
        }
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'category_id' => ['required', 'integer', Rule::exists('categories', 'id')->where('is_active', true)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'category_id.required' => 'The category id field is required.',
            'category_id.exists' => 'The selected category does not exist.',
        ];
    }
}

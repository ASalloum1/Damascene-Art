<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Contracts\Validation\ValidationRule;

class StoreWishListRequest extends ApiFormRequest
{
    protected function prepareForValidation(): void
    {
        if ($this->filled('products_id') && ! $this->filled('product_id')) {
            $this->merge([
                'product_id' => $this->input('products_id'),
            ]);
        }
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'product_id' => ['required', 'integer', 'exists:products,id'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'product_id.required' => 'The product id field is required.',
            'product_id.exists' => 'The selected product does not exist.',
        ];
    }
}

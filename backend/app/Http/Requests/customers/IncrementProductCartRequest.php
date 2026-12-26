<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Contracts\Validation\ValidationRule;

class IncrementProductCartRequest extends ApiFormRequest
{
    protected function prepareForValidation(): void
    {
        if ($this->filled('id') && ! $this->filled('product_cart_id')) {
            $this->merge([
                'product_cart_id' => $this->input('id'),
            ]);
        }
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'product_cart_id' => ['required', 'integer', 'exists:product_carts,id'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'product_cart_id.required' => 'The product cart id field is required.',
            'product_cart_id.exists' => 'The selected product cart row does not exist.',
        ];
    }
}

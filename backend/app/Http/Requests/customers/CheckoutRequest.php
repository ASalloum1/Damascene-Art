<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use App\Support\Countries;
use Illuminate\Validation\Rule;

class CheckoutRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            /** Required without `address_id`: a saved address supplies its own country, so this one is neither used nor checked. */
            'country' => [Rule::excludeIf($this->filled('address_id')), ...Countries::rules()],
            'street' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            'zip_code' => ['nullable', 'string', 'max:255'],
            'phone' => ['required', 'string', 'max:255'],
            'address_id' => ['nullable', 'integer', 'exists:addresses,id'],
            ...CheckoutQuoteRequest::SHIPPING_RULES,
            'payment_method' => ['required', 'string', 'in:cash_on_delivery'],
            'note' => ['nullable', 'string'],
            'price_review_token' => ['nullable', 'string', 'size:64'],
        ];
    }

    public function messages(): array
    {
        return Countries::messages($this);
    }
}

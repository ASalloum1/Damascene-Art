<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;

class ReturnOrderItemsRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.product_cart_id' => ['required', 'integer', 'min:1'],
            'items.*.unit_ordinal' => ['required', 'integer', 'min:1'],
            'items.*.reason' => ['required', 'in:customer_preference,store_error,arrival_damage'],
            'items.*.note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}

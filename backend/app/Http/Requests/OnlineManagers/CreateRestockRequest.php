<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;

class CreateRestockRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.product_id' => ['required', 'integer', 'distinct', 'exists:products,id'],
            'items.*.quantity' => ['sometimes', 'nullable', 'integer', 'min:1'],
        ];
    }
}

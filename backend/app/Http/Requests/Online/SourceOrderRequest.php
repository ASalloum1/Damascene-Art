<?php

namespace App\Http\Requests\Online;

use App\Http\Requests\ApiFormRequest;

class SourceOrderRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'store_ids' => ['required', 'array', 'min:1'],
            'store_ids.*' => ['required', 'integer', 'distinct', 'exists:stores,id'],
        ];
    }
}

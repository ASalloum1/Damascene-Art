<?php

namespace App\Http\Requests\Pos;

class UpdateLineRequest extends DraftRevisionRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'product_id' => ['required', 'integer', 'min:1'],
            'quantity' => ['required', 'integer', 'min:0'],
        ];
    }
}

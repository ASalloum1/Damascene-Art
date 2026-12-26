<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class ReorderCategoriesRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'category_ids' => ['required', 'array', 'min:1'],
            'category_ids.*' => ['required', 'integer'],
        ];
    }
}

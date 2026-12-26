<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class DeleteCategoryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'target_category_id' => ['nullable', 'integer', 'exists:categories,id'],
        ];
    }
}

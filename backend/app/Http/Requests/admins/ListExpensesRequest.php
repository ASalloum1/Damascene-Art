<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class ListExpensesRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'store_id' => ['sometimes', 'integer', 'exists:stores,id'],
        ];
    }
}

<?php

namespace App\Http\Requests\Treasury;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Validation\Rule;

class ManagementTreasuryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            /** The page of the account's movements, the latest first. */
            'page' => ['sometimes', 'integer', 'min:1', 'max:100000'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 25, 50])],
        ];
    }
}

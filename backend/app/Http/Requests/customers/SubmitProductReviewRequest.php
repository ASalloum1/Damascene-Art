<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use App\Support\ReviewRules;

class SubmitProductReviewRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'rating' => ['required', 'integer', 'between:1,5'],
            'text' => ['nullable', 'string', 'max:'.ReviewRules::PRODUCT_TEXT_MAX],
        ];
    }
}

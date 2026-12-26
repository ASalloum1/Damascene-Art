<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;

class ListProductReviewsRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'rating' => ['nullable', 'integer', 'between:1,5'],
        ];
    }
}

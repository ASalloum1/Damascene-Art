<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use App\Support\ReviewRules;

class SubmitStoreFeedbackRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'order_id' => ['required', 'integer'],
            'rating' => ['required', 'integer', 'between:1,5'],
            'text' => ['nullable', 'string', 'max:'.ReviewRules::STORE_TEXT_MAX],
        ];
    }
}

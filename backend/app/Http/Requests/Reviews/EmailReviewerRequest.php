<?php

namespace App\Http\Requests\Reviews;

use App\Http\Requests\ApiFormRequest;
use App\Support\ReviewRules;

class EmailReviewerRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'subject' => ['required', 'string', 'max:255'],
            'message' => ['required', 'string', 'min:'.ReviewRules::EMAIL_REPLY_MIN, 'max:10000'],
        ];
    }
}

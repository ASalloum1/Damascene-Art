<?php

namespace App\Http\Requests\Reviews;

use App\Http\Requests\ApiFormRequest;
use App\Support\ReviewRules;

class PublicReplyRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'text' => ['required', 'string', 'max:'.ReviewRules::PUBLIC_REPLY_MAX],
        ];
    }
}

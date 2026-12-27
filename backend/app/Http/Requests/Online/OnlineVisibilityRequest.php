<?php

namespace App\Http\Requests\Online;

use App\Http\Requests\ApiFormRequest;

class OnlineVisibilityRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return ['visible' => ['required', 'boolean']];
    }
}

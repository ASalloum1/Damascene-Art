<?php

namespace App\Http\Requests\Online;

use App\Http\Requests\ApiFormRequest;

class SourceStatusRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return ['enabled' => ['required', 'boolean']];
    }
}

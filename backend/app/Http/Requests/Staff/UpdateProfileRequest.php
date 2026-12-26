<?php

namespace App\Http\Requests\Staff;

use App\Http\Requests\ApiFormRequest;
use App\Rules\UniqueEmail;

class UpdateProfileRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'first_name' => ['sometimes', 'string', 'max:255'],
            'last_name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'email', 'max:255', new UniqueEmail($this->user()->id)],
            'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
            'address' => ['sometimes', 'nullable', 'string'],
        ];
    }
}

<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Rules\UniqueEmail;
use Illuminate\Validation\Rule;

class UpdateUserRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'first_name' => ['sometimes', 'string', 'max:255'],
            'last_name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', CustomerAccountRequest::NO_NUL_BYTE, 'email', 'max:255', new UniqueEmail((int) $this->route('user'))],
            'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
            'address' => ['sometimes', 'nullable', 'string'],
            'role' => ['sometimes', 'string', 'in:admin,store-manager,online-manager,customers'],
            'status' => ['sometimes', 'string', 'in:active,disabled'],
            'store_id' => ['sometimes', 'nullable', 'integer', Rule::exists('stores', 'id')->where('kind', 'physical')],
        ];
    }
}

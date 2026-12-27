<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Rules\UniqueEmail;
use Illuminate\Validation\Rule;

class CreateUserRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', new UniqueEmail],
            'password' => CustomerAccountRequest::NEW_PASSWORD,
            'phone' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string'],
            'role' => ['required', 'string', 'in:admin,store-manager,online-manager,customers'],
            'status' => ['required', 'string', 'in:active,disabled'],
            // A branch only: never the Online store or the central warehouse (ADR 0006).
            'store_id' => ['nullable', 'integer', Rule::exists('stores', 'id')->where('kind', 'physical')],
        ];
    }
}

<?php

namespace App\Http\Requests\Auth;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Support\Facades\Auth;

class LoginRequest extends ApiFormRequest
{
    public function rules(): array
    {
        // Somebody who is signed in already gets an answer about that, whatever they sent.
        $isSignedIn = Auth::guard($this->attributes->get('portal.scope'))->check();

        return $isSignedIn ? [] : [
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string'],
            'remember' => ['sometimes', 'boolean'],
        ];
    }
}

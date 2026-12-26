<?php

namespace App\Http\Requests\Auth;

use App\Http\Requests\ApiFormRequest;

class UpdatePasswordRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'current_password' => ['required', 'string'],
            'password' => CustomerAccountRequest::NEW_PASSWORD,
        ];
    }

    /** Signs this browser out: the new password ended every session of the account. */
    public function endPortalSession(): void
    {
        if ($this->attributes->has('portal.scope')) {
            // BootstrapPortalSession reads its own request; this one only has a copy of its attributes
            // (Illuminate\Http\Request::createFrom(), which FormRequestServiceProvider calls).
            request()->attributes->set('portal.ended', true);
        }
    }
}

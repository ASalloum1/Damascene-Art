<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;

class CorrectVendorNoteRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'body' => ['required', 'string', 'max:10000'],
            'reason' => ['required', 'string', 'max:10000'],
        ];
    }
}

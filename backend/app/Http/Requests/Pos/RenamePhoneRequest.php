<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

class RenamePhoneRequest extends FormRequest
{
    public function rules(): array
    {
        return ['label' => ['required', 'string', 'max:80']];
    }
}

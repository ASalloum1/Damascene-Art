<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

/** A request about the open sale names the browser tab that holds it. */
class DraftTabRequest extends FormRequest
{
    public function rules(): array
    {
        return ['tab_id' => ['required', 'uuid']];
    }
}

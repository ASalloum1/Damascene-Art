<?php

namespace App\Http\Requests\SpecialRequests;

use Illuminate\Foundation\Http\FormRequest;

class MarkAsReadRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'read' => ['required', 'boolean'],
        ];
    }
}

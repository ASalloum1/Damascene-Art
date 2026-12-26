<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

class ConfirmSaleReturnRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'revision' => ['required', 'integer', 'min:1'],
            'items' => ['prohibited'],
            'actual_paid' => ['prohibited'],
        ];
    }
}

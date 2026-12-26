<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

class DiscardSaleReturnRequest extends FormRequest
{
    public function rules(): array
    {
        return ['revision' => ['required', 'integer', 'min:1']];
    }
}

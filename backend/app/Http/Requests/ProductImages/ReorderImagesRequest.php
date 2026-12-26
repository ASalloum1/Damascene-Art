<?php

namespace App\Http\Requests\ProductImages;

use Illuminate\Foundation\Http\FormRequest;

class ReorderImagesRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'order' => ['required', 'array', 'min:1', 'max:5'],
            'order.*' => ['required', 'integer', 'distinct'],
        ];
    }
}

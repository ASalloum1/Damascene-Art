<?php

namespace App\Http\Requests\ProductImages;

use Illuminate\Foundation\Http\FormRequest;

class DeleteImageRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'replacement_image_id' => ['nullable', 'integer', 'min:1'],
        ];
    }
}

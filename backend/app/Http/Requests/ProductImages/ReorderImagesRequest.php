<?php

namespace App\Http\Requests\ProductImages;

use App\Services\shared\ProductImageGalleryService;
use Illuminate\Foundation\Http\FormRequest;

class ReorderImagesRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'order' => ['required', 'array', 'min:1', 'max:'.ProductImageGalleryService::MAX_IMAGES],
            'order.*' => ['required', 'integer', 'distinct'],
        ];
    }
}

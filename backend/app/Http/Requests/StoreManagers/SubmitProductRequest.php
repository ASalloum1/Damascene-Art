<?php

namespace App\Http\Requests\StoreManagers;

use App\Services\shared\ProductImageGalleryService;

class SubmitProductRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'type' => ['required', 'in:addition,modification,restock'],
            // What else is needed depends on the type, so a wrong one is refused alone.
            ...match ($this->input('type')) {
                'restock' => [
                    /** Only when `type` is `restock`. Required then. */
                    'items' => ['required', 'array', 'min:1', 'max:100'],
                    'items.*.product_id' => ['required', 'integer', 'distinct', 'exists:products,id'],
                    'items.*.quantity' => ['sometimes', 'nullable', 'integer', 'min:1'],
                ],
                'addition', 'modification' => [
                    'product_id' => ['nullable', 'integer', 'exists:products,id'],
                    'quantity' => ['nullable', 'integer', 'min:1'],
                    'name' => ['nullable', 'required_without:product_id', 'string', 'max:255'],
                    'details' => ['nullable', 'required_without:product_id', 'string', 'max:10000'],
                    'price' => ['nullable', 'required_without:product_id', 'numeric', 'min:0'],
                    'gallery' => ['nullable', 'string'],
                    'scene_draft_id' => ['nullable', 'uuid'],
                    'images' => ['sometimes', 'array', 'max:'.ProductImageGalleryService::MAX_IMAGES],
                    'images.*' => ['required', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
                    'image' => ['prohibited'],
                    'qr_enabled' => ['sometimes', 'boolean'],
                    'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
                ],
                default => [],
            },
        ];
    }
}

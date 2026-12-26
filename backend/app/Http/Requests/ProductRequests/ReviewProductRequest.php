<?php

namespace App\Http\Requests\ProductRequests;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\BackofficeService;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\ProductNameTranslator;

class ReviewProductRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'decision' => ['required', 'in:approve,edit,link,reject'],
            'linked_product_id' => ['nullable', 'required_if:decision,link', 'integer', 'exists:products,id'],
            'rejection_reason' => ['nullable', 'required_if:decision,reject', 'string', 'max:2000'],
            'name_en' => ['exclude_if:decision,reject', ...ProductNameTranslator::englishNameRules()],
            'details_en' => ['exclude_if:decision,reject', 'nullable', 'string', 'max:10000'],
            'max_quantity_per_order' => ['exclude_if:decision,reject', ...BackofficeService::orderLimitRules()],
            'name' => ['sometimes', 'string', 'max:255'],
            'details' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'price' => ['sometimes', 'numeric', 'min:0'],
            'gallery' => ['nullable', 'string'],
            'images' => ['sometimes', 'array', 'max:'.ProductImageGalleryService::MAX_IMAGES],
            'images.*' => ['required', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
            'image' => ['prohibited'],
            'approve_scene' => ['sometimes', 'boolean'],
            'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
        ];
    }
}

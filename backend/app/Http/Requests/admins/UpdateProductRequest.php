<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\BackofficeService;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\ProductNameTranslator;

class UpdateProductRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'name_en' => ['sometimes', ...ProductNameTranslator::englishNameRules()],
            'details_en' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'max_quantity_per_order' => BackofficeService::orderLimitRules((int) $this->route('product')),
            'details' => ['sometimes', 'nullable', 'string', 'max:10000'],
            // Stock moves through intake and transfers, never a card edit (ADR 0043).
            'store_id' => ['prohibited'],
            'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
            'category_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'old_price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'new_price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'quantity' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'amount' => ['sometimes', 'nullable', 'integer', 'min:0'],
            // The gallery routes own the primary; products.image is only its mirror.
            'image' => ['prohibited'],
            'images' => ['sometimes', 'array', 'min:1', 'max:'.ProductImageGalleryService::MAX_IMAGES],
            'images.*' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
            'status' => ['sometimes', 'nullable', 'string', 'max:255'],
            'average_rate' => ['sometimes', 'nullable', 'numeric', 'min:0'],
        ];
    }
}

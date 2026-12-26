<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\BackofficeService;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\ProductNameTranslator;

class CreateProductRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            // Optional; without it the queue translates the Arabic name (ADR 0038).
            'name_en' => ProductNameTranslator::englishNameRules(),
            'max_quantity_per_order' => BackofficeService::orderLimitRules(),
            // Optional: the stock's location (ADR 0043). Without it the quantity stays legacy stock.
            'store_id' => ['nullable', 'integer', 'exists:stores,id'],
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'category_name' => ['nullable', 'string', 'max:255'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'old_price' => ['nullable', 'numeric', 'min:0'],
            'new_price' => ['nullable', 'numeric', 'min:0'],
            'quantity' => ['nullable', 'integer', 'min:0'],
            'amount' => ['nullable', 'integer', 'min:0'],
            // The gallery is the source; products.image only mirrors its primary.
            'image' => ['prohibited'],
            'images' => ['sometimes', 'array', 'min:1', 'max:'.ProductImageGalleryService::MAX_IMAGES],
            'images.*' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
            'status' => ['nullable', 'string', 'max:255'],
            'average_rate' => ['nullable', 'numeric', 'min:0'],
        ];
    }
}

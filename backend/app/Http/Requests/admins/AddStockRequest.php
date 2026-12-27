<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\ProductRequestService;
use App\Services\shared\ProductNameTranslator;

class AddStockRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'store_id' => ['required', 'integer', 'exists:stores,id'],
            'product_id' => ['nullable', 'integer', 'exists:products,id'],
            'category_id' => ['nullable', 'integer', 'exists:categories,id', 'prohibits:product_id'],
            'quantity' => ['required', 'integer', 'min:1'],
            'name' => ['nullable', 'required_without:product_id', 'string', 'max:255'],
            // A new card's optional English name (ADR 0038); without it the queue translates.
            'name_en' => [...ProductNameTranslator::englishNameRules(), 'prohibits:product_id'],
            'details_en' => ['nullable', 'string', 'max:10000', 'prohibits:product_id'],
            'max_quantity_per_order' => [...BackofficeService::orderLimitRules(), 'prohibits:product_id'],
            'details' => ['nullable', 'required_without:product_id', 'string', 'max:10000'],
            'price' => ['nullable', 'required_without:product_id', 'numeric', 'min:0'],
            'qr_enabled' => ['nullable', 'boolean'],
        ] + ProductRequestService::directAddImageRules();
    }
}

<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\BackofficeService;
use App\Services\backoffice\ProductRequestService;
use App\Services\shared\ProductNameTranslator;

class AddStockRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'product_id' => ['nullable', 'integer', 'exists:products,id'],
            'quantity' => ['required', 'integer', 'min:1'],
            'name' => ['nullable', 'required_without:product_id', 'string', 'max:255'],
            'details' => ['nullable', 'required_without:product_id', 'string', 'max:10000'],
            'price' => ['nullable', 'required_without:product_id', 'numeric', 'min:0'],
            'name_en' => [...ProductNameTranslator::englishNameRules(), 'prohibits:product_id'],
            'details_en' => ['nullable', 'string', 'max:10000', 'prohibits:product_id'],
            'max_quantity_per_order' => [...BackofficeService::orderLimitRules(), 'prohibits:product_id'],
            // A new card's catalog-wide category from the staff list; inactive ones too (#325).
            'category_id' => ['nullable', 'integer', 'exists:categories,id', 'prohibits:product_id'],
            'qr_enabled' => ['nullable', 'boolean'],
        ] + ProductRequestService::directAddImageRules();
    }
}

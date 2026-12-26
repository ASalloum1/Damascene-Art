<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\BackofficeService;
use App\Services\shared\ProductNameTranslator;

class UpdateProductRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'details' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'price' => ['sometimes', 'numeric', 'min:0'],
            'name_en' => ['sometimes', ...ProductNameTranslator::englishNameRules()],
            'details_en' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'max_quantity_per_order' => BackofficeService::orderLimitRules((int) $this->route('product')),
            // The same picker as the add form (#325): an inactive category is allowed, null is «غير مصنف».
            'category_id' => ['sometimes', 'nullable', 'integer', 'exists:categories,id'],
        ];
    }
}

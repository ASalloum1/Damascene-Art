<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\Product;
use Illuminate\Http\Request;

/**
 * A product on a category's card.
 *
 * @mixin Product
 */
class ProductPreviewResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'name_en' => $this->name_en,
            'price' => (float) ($this->new_price ?? 0),
            'status' => $this->status,
        ];
    }
}

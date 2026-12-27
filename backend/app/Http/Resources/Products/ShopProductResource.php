<?php

namespace App\Http\Resources\Products;

use App\Models\Product;
use Illuminate\Http\Request;

/**
 * A product in the shop's lists, with the rating of its visible reviews only (`public_rating`).
 *
 * @mixin Product
 */
class ShopProductResource extends CatalogProductResource
{
    public function toArray(Request $request): array
    {
        return [
            ...parent::toArray($request),
            'average_rate' => $this->public_rating === null ? null : (float) $this->public_rating,
        ];
    }
}

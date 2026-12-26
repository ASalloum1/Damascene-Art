<?php

namespace App\Http\Resources\Categories;

use App\Http\Resources\ApiResource;
use App\Models\Category;
use Illuminate\Http\Request;

/**
 * A category as the shop pages of a customer get it, with the columns of its table.
 *
 * @mixin Category
 */
class CategoryRecordResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            'name_en' => $this->name_en,
            'position' => $this->position,
            'is_active' => $this->is_active,
            ...(array_key_exists('products_count', $this->resource->getAttributes()) ? [
                /** @var int the products that the shop shows in it now */
                'products_count' => $this->products_count,
            ] : []),
            'english_name' => $this->english_name,
        ];
    }
}

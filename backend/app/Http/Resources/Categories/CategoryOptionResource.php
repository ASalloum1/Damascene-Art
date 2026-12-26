<?php

namespace App\Http\Resources\Categories;

use App\Http\Resources\ApiResource;
use App\Models\Category;
use Illuminate\Http\Request;

/**
 * A category that a manager can choose for a product.
 *
 * @mixin Category
 */
class CategoryOptionResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'name_en' => $this->name_en,
            'is_active' => $this->is_active,
            'english_name' => $this->english_name,
        ];
    }
}

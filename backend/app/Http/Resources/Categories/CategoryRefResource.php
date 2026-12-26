<?php

namespace App\Http\Resources\Categories;

use App\Http\Resources\ApiResource;
use App\Models\Category;
use Illuminate\Http\Request;

/**
 * A category as a product request names it.
 *
 * @mixin Category
 */
class CategoryRefResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'name_en' => $this->name_en,
            'is_active' => (bool) $this->is_active,
        ];
    }
}

<?php

namespace App\Http\Resources\Categories;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Products\ProductPreviewResource;
use App\Models\Category;
use App\Models\Product;
use Illuminate\Http\Request;

/** @mixin Category */
class StaffCategoryResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $products = $this->resource->relationLoaded('products') ? $this->products : collect();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'name_en' => $this->name_en,
            'is_active' => $this->is_active,
            'position' => (int) $this->position,
            'products_count' => (int) ($this->products_count ?? $products->count()),
            // What customers find in it now; without the controller's count, a category that was just added.
            'shop_products_count' => (int) ($this->shop_products_count ?? 0),
            /** @var list<ProductPreviewResource> */
            'preview_products' => $products->take(4)->map(fn (Product $product): array => ProductPreviewResource::make($product)->resolve())->values()->all(),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }
}

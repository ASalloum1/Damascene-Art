<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Http\Request;

/** @mixin ProductImage */
class ProductImageResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'product_id' => $this->product_id,
            'image_path' => $this->image_path,
            'image_url' => ProductImagePath::url($this->image_path),
            'source' => $this->source,
            'created_by_user_id' => $this->created_by_user_id,
            'is_primary' => (bool) $this->is_primary,
            'sort_order' => (int) $this->sort_order,
            'created_at' => $this->created_at,
        ];
    }
}

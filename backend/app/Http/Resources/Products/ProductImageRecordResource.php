<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\ProductImage;
use Illuminate\Http\Request;

/**
 * A picture of a product, with the columns of its table.
 *
 * @mixin ProductImage
 */
class ProductImageRecordResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'product_id' => $this->product_id,
            'image_path' => $this->image_path,
            'source_product_request_id' => $this->source_product_request_id,
            'source_marketing_scene_draft_id' => $this->source_marketing_scene_draft_id,
            'created_by_user_id' => $this->created_by_user_id,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            'source' => $this->source,
            'is_primary' => $this->is_primary,
            'sort_order' => $this->sort_order,
            'publication_key' => $this->publication_key,
            'approved_by_user_id' => $this->approved_by_user_id,
        ];
    }
}

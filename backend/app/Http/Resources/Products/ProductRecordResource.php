<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Categories\CategoryRecordResource;
use App\Models\Product;
use App\Models\ProductImage;
use Illuminate\Http\Request;

/**
 * A product as the shop pages of a customer get it, with the columns of its table.
 *
 * @mixin Product
 */
class ProductRecordResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'category_id' => $this->category_id,
            'name' => $this->name,
            'old_price' => $this->old_price,
            'new_price' => $this->new_price,
            'image' => $this->image,
            'status' => $this->status,
            'average_rate' => $this->average_rate,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            'details' => $this->details,
            'qr_enabled' => $this->qr_enabled,
            'online_hidden' => $this->online_hidden,
            'details_en' => $this->details_en,
            /** @var bool */
            'in_stock' => $this->in_stock,
            ...(array_key_exists('max_quantity', $this->resource->getAttributes()) ? [
                /** @var int the most pieces that one order can have */
                'max_quantity' => $this->max_quantity,
            ] : []),
            'images' => $this->images,
            'english_name' => $this->english_name,
            ...($this->resource->relationLoaded('category') ? [
                'category' => $this->category ? CategoryRecordResource::make($this->category)->resolve() : null,
            ] : []),
            ...($this->resource->relationLoaded('productImages') ? [
                /** @var list<ProductImageRecordResource> */
                'product_images' => $this->productImages->map(fn (ProductImage $image): array => ProductImageRecordResource::make($image)->resolve())->all(),
            ] : []),
        ];
    }
}

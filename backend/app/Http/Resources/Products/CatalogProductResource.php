<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\Product;
use App\Support\ApiPresenter;
use App\Support\Lettering;
use App\Support\ProductImagePath;
use Illuminate\Http\Request;

/**
 * A product as a customer sees it: never the supplying branch or the exact stock (ADR 0041).
 *
 * @mixin Product
 */
class CatalogProductResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'english_name' => $this->english_name,
            'details' => $this->details,
            'details_en' => $this->details_en,
            'image' => $this->image,
            'images' => $this->productImages
                ->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])
                ->map(fn ($image) => ProductImagePath::url($image->image_path))
                ->values()
                ->all(),
            'price' => (float) ($this->new_price ?? $this->old_price ?? 0),
            'old_price' => $this->old_price,
            'new_price' => $this->new_price,
            /** @var bool|null */
            'in_stock' => $this->in_stock,
            'status' => ApiPresenter::normalizeProductStatus($this->status),
            'status_label' => ApiPresenter::productStatusLabel($this->status),
            'average_rate' => $this->average_rate,
            'category' => $this->category ? [
                'id' => $this->category->id,
                'name' => $this->category->name,
                'english_name' => $this->category->english_name,
            ] : null,
            /**
             * Whether a name or other words can be put on it: in shell or by laser, not in shell (copper and brass), or not at all (painted tile).
             *
             * @var 'any'|'no_shell'|'none'
             */
            'lettering' => Lettering::on($this->resource),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

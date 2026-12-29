<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\Product;
use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Http\Request;

/**
 * A product that looks like the customer's photo, at its best-matching image.
 *
 * @mixin Product
 */
class VisualSearchMatchResource extends ApiResource
{
    public function __construct(
        Product $product,
        private readonly ProductImage $image,
        private readonly float $score,
        /** @var 'closest'|'close'|'same_kind' */
        private readonly string $group,
        private readonly int $rank,
    ) {
        parent::__construct($product);
    }

    public function toArray(Request $request): array
    {
        return [
            'product' => [
                'id' => (int) $this->id,
                'name' => $this->name,
                'english_name' => $this->english_name,
                'price' => (float) ($this->new_price ?? $this->old_price ?? 0),
                'currency' => 'USD',
                /** @var bool */
                'in_stock' => $this->in_stock,
                /** @var string|null */
                'thumbnail_url' => $this->images[0] ?? ProductImagePath::url((string) $this->resource->image),
                'category' => $this->category ? [
                    'id' => (int) $this->category->id,
                    'name' => $this->category->name,
                    'english_name' => $this->category->english_name,
                ] : null,
            ],
            'product_image_id' => (int) $this->image->id,
            'matched_image_url' => ProductImagePath::url($this->image->image_path),
            'similarity_score' => $this->score,
            /**
             * The closest product stands alone, then come the next closest of any kind, then the others of its kind. Without `same_kind` when the closest is unsure or fewer than two would stand there.
             *
             * @var 'closest'|'close'|'same_kind'
             */
            'group' => $this->group,
            /** Its place among all the results, from 1. */
            'rank' => $this->rank,
        ];
    }
}

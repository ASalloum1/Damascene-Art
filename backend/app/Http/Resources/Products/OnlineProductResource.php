<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\Product;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * A product in the online store's catalog, with where its stock comes from.
 *
 * @mixin Product
 */
class OnlineProductResource extends ApiResource
{
    /** @param  array{own_stock: int, has_site_balance: bool, available_quantity: int, sources: list<array<string, mixed>>}  $stock */
    public function __construct(
        Product $product,
        private readonly array $stock,
    ) {
        parent::__construct($product);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'name_en' => $this->name_en,
            'english_name' => $this->english_name,
            'max_quantity_per_order' => $this->max_quantity_per_order,
            'details' => $this->details,
            'details_en' => $this->details_en,
            'image' => $this->image,
            'images' => $this->images,
            'price' => (float) ($this->new_price ?? $this->old_price ?? 0),
            'category' => $this->category?->name,
            'category_english_name' => $this->category?->english_name,
            // The edit form opens on the card's category (#325).
            'category_id' => $this->category_id,
            'qr_code' => $this->qr_code,
            'status' => ApiPresenter::normalizeProductStatus($this->status),
            'online_visible' => ! $this->online_hidden,
            'own_stock' => $this->stock['own_stock'],
            'has_site_balance' => $this->stock['has_site_balance'],
            'available_quantity' => $this->stock['available_quantity'],
            /**
             * The central warehouse names its grant, and a branch its `location_quantity`.
             *
             * @var list<array{
             *     store_id: int, name: string, kind: string, enabled: bool, visible: bool, available_quantity: int,
             *     granted_quantity?: int, warehouse_allowance_remaining?: int, offered_quantity?: int, location_quantity?: int,
             * }>
             */
            'sources' => $this->stock['sources'],
        ];
    }
}

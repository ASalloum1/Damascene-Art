<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\Product;
use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin Product */
class StaffProductResource extends ApiResource
{
    public function __construct(
        Product $product,
        private readonly ?Store $inventoryStore = null,
    ) {
        parent::__construct($product);
    }

    public function toArray(Request $request): array
    {
        $this->loadMissing(['category', 'productImages']);

        return [
            'id' => $this->id,
            'name' => $this->name,
            // What staff wrote; the form never shows the automatic translation as theirs.
            'name_en' => $this->name_en,
            'max_quantity_per_order' => $this->max_quantity_per_order,
            'english_name' => $this->english_name,
            'details' => $this->details,
            'details_en' => $this->details_en,
            'image' => $this->image,
            'images' => $this->images,
            'qr_enabled' => (bool) $this->qr_enabled,
            'qr_code' => $this->qr_code,
            'price' => (float) ($this->new_price ?? $this->old_price ?? 0),
            'old_price' => $this->old_price,
            'new_price' => $this->new_price,
            ...($this->inventoryStore ? ['has_site_balance' => $this->stockBalances->isNotEmpty()] : []),
            'stock' => $this->inventoryStore
                ? (int) ($this->stockBalances->first()?->quantity ?? 0)
                : (int) $this->amount,
            'status' => ApiPresenter::normalizeProductStatus($this->status),
            'status_label' => ApiPresenter::productStatusLabel($this->status),
            'rating' => (float) ($this->average_rate ?? 0),
            'review_count' => (int) ($this->rate_feedback_products_count ?? $this->rateFeedbackProducts()->count()),
            'category' => $this->category ? [
                'id' => $this->category->id,
                'name' => $this->category->name,
                'name_en' => $this->category->name_en,
            ] : null,
            // The English QR label prints it, as it prints `english_name` (#375).
            'category_english_name' => $this->category?->english_name,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

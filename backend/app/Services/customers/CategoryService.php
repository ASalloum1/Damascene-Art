<?php

namespace App\Services\customers;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Database\Eloquent\Collection;

class CategoryService
{
    public function __construct(
        private readonly ProductService $productService,
    ) {}

    /**
     * Count the whole shop assortment before the shopper's filters (ADR 0041), or with
     * `$soldOut` the sold-out products the shop lists apart (#375).
     *
     * @return Collection<int, Category>
     */
    public function all(bool $soldOut = false)
    {
        $products = Product::query()
            ->customerVisible()
            ->whereNotNull('category_id')
            ->with('category:id,is_active')
            ->get(['id', 'category_id', 'amount', 'online_hidden']);
        $counts = ($soldOut
            ? $this->productService->soldOutForShop($products)
            : $this->productService->availableForShop($products))->countBy('category_id');

        return Category::query()
            ->where('is_active', true)
            ->whereKey($counts->keys())
            ->orderBy('position')
            ->orderBy('id')
            ->get()
            ->each(fn (Category $category) => $category->setAttribute('products_count', $counts[$category->id]));
    }
}

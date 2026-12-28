<?php

namespace App\Services\customers;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Collection as SupportCollection;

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
        $counts = $this->shopCounts($soldOut);

        return Category::query()
            ->where('is_active', true)
            ->whereKey($counts->keys())
            ->orderBy('position')
            ->orderBy('id')
            ->get()
            ->each(fn (Category $category) => $category->setAttribute('products_count', $counts[$category->id]));
    }

    /**
     * How many products the shop lists now, by category id; key 0 holds the products without a category. A hidden
     * category has none, and neither has one whose products are all hidden or sold out.
     *
     * @return SupportCollection<int, int>
     */
    public function shopCounts(bool $soldOut = false): SupportCollection
    {
        $products = Product::query()
            ->customerVisible()
            ->with('category:id,is_active')
            ->get(['id', 'category_id', 'amount', 'online_hidden']);

        return $this->productService->forShop($products, $soldOut)
            ->countBy(fn (Product $product): int => (int) $product->category_id);
    }
}

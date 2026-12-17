<?php

namespace App\Services\customers;

use App\Models\Category;
use App\Models\Product;
use App\Services\online\OnlineInventoryService;
use Illuminate\Database\Eloquent\Collection;

class ProductService
{
    public function __construct(
        private readonly OnlineInventoryService $onlineInventoryService,
    ) {}

    /**
     * @return Collection<int, Product>
     */
    public function allWithCategories()
    {
        return $this->forCustomers(Product::query()
            ->customerVisible()
            ->with(['category', 'productImages'])
            ->orderBy('id')
            ->get());
    }

    public function findCategoryOrFail(int $categoryId): Category
    {
        return Category::query()->where('is_active', true)->findOrFail($categoryId)->makeHidden('store_id');
    }

    public function findProductOrFail(int $productId): Product
    {
        $product = Product::query()
            ->customerVisible()
            ->with(['category', 'productImages'])
            ->whereKey($productId)
            ->firstOrFail();

        return $this->forCustomers($product);
    }

    /**
     * @param  list<int>  $productIds
     * @return Collection<int, Product>
     */
    public function findProductsByIds(array $productIds): Collection
    {
        $productIds = array_values(array_unique(array_map('intval', $productIds)));
        if ($productIds === []) {
            return new Collection;
        }

        return $this->forCustomers(Product::query()
            ->customerVisible()
            ->whereKey($productIds)
            ->with(['category', 'productImages'])
            ->get());
    }

    /**
     * @return Collection<int, Product>
     */
    public function byCategory(Category $category)
    {
        return $this->forCustomers(Product::query()
            ->customerVisible()
            ->where('category_id', $category->id)
            ->with(['category', 'productImages'])
            ->orderBy('id')
            ->get());
    }

    /**
     * Sets each product's online availability and hides the branch its category
     * belonged to: customers never see the supplying branch (ADR 0041).
     */
    private function forCustomers(Product|Collection $products): Product|Collection
    {
        foreach ($products instanceof Product ? [$products] : $products as $product) {
            $product->category?->makeHidden('store_id');
        }

        $availability = $this->onlineInventoryService->customerAvailability(
            $products instanceof Collection ? $products : [$products],
        );

        if ($products instanceof Product) {
            $products->setAttribute('amount', $availability[$products->id]);

            return $products;
        }

        foreach ($products as $product) {
            $product->setAttribute('amount', $availability[$product->id]);
        }

        return $products;
    }
}

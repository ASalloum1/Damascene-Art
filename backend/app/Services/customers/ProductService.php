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
        return $this->withCustomerAvailability(Product::query()
            ->customerVisible()
            ->where('online_hidden', false)
            ->with(['category', 'productImages'])
            ->orderBy('id')
            ->get());
    }

    public function findCategoryOrFail(int $categoryId): Category
    {
        return Category::query()->findOrFail($categoryId);
    }

    public function findProductOrFail(int $productId): Product
    {
        $product = Product::query()
            ->customerVisible()
            ->where('online_hidden', false)
            ->with(['category', 'productImages'])
            ->whereKey($productId)
            ->firstOrFail();

        return $this->withCustomerAvailability($product);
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

        return $this->withCustomerAvailability(Product::query()
            ->customerVisible()
            ->where('online_hidden', false)
            ->whereKey($productIds)
            ->with(['category', 'productImages'])
            ->get());
    }

    /**
     * @return Collection<int, Product>
     */
    public function byCategory(Category $category)
    {
        return $this->withCustomerAvailability(Product::query()
            ->customerVisible()
            ->where('online_hidden', false)
            ->where('category_id', $category->id)
            ->with(['category', 'productImages'])
            ->orderBy('id')
            ->get());
    }

    private function withCustomerAvailability(Product|Collection $products): Product|Collection
    {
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

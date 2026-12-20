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
        return Category::query()->where('is_active', true)->findOrFail($categoryId);
    }

    public function findProductOrFail(int $productId): Product
    {
        $product = Product::query()
            ->customerVisible()
            ->with(['category', 'productImages'])
            ->whereKey($productId)
            ->firstOrFail();

        return $this->withPurchaseLimit($product);
    }

    public function withPurchaseLimit(Product $product): Product
    {
        $this->forCustomers($product);
        $product->setAttribute('max_quantity', $this->purchaseLimit($product->amount));

        return $product;
    }

    public function purchaseLimit(int $availableQuantity): int
    {
        return max(0, min($availableQuantity, config('cart.max_quantity_per_order')));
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
        return $this->availableForShop(Product::query()
            ->customerVisible()
            ->where('category_id', $category->id)
            ->with(['category', 'productImages'])
            ->orderBy('id')
            ->get());
    }

    /**
     * Apply the shop rule to visible products before counting or paging (ADR 0041).
     * Details, request pickers and visual search may still show sold-out products.
     *
     * @param  Collection<int, Product>  $products
     * @return Collection<int, Product>
     */
    public function availableForShop(Collection $products): Collection
    {
        return $this->forCustomers($products)
            ->filter(fn (Product $product): bool => $product->amount > 0)
            ->values();
    }

    /**
     * Sets each product's online availability.
     */
    private function forCustomers(Product|Collection $products): Product|Collection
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

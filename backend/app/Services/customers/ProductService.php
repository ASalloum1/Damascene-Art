<?php

namespace App\Services\customers;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductCart;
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
        $this->forCustomers(new Collection([$product]));
        $product->setAttribute('max_quantity', config('cart.max_quantity_per_order'));

        return $product;
    }

    public function assertWithinOrderLimit(int $quantity): void
    {
        $maximum = config('cart.max_quantity_per_order');
        if ($quantity <= $maximum) {
            return;
        }

        $message = 'This exceeds the per-order limit for this product.';
        abort(response()->json([
            'code' => 'cart_quantity_limit',
            'message' => $message,
            'max_quantity' => $maximum,
            'errors' => ['count' => [$message]],
        ], 422));
    }

    /** @param  Collection<int, ProductCart>  $lines */
    public function presentCartLines(Collection $lines): void
    {
        $lines->loadMissing('product.category');
        $availability = $this->onlineInventoryService->customerAvailability($lines->pluck('product')->filter());
        foreach ($lines->groupBy('product_id') as $productId => $rows) {
            $available = $rows->first()->product?->isCustomerVisible() ? ($availability[$productId] ?? 0) : 0;
            $enough = $rows->sum('count') <= $available;
            foreach ($rows as $line) {
                $line->makeHidden('product_snapshot');
                $line->setAttribute('in_stock', $available > 0);
                $line->setAttribute('quantity_available', $enough);
                $line->setAttribute('max_quantity', config('cart.max_quantity_per_order'));
                $line->product?->makeHidden('amount')
                    ->setAttribute('in_stock', $line->in_stock)
                    ->setAttribute('max_quantity', $line->max_quantity);
            }
        }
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
     * Keep the exact online balance available to server-side purchase checks only.
     *
     * @param  Collection<int, Product>  $products
     * @return Collection<int, Product>
     */
    public function forCustomers(Collection $products): Collection
    {
        $availability = $this->onlineInventoryService->customerAvailability($products);

        foreach ($products as $product) {
            $product->makeHidden('amount')
                ->setAttribute('amount', $availability[$product->id])
                ->setAttribute('in_stock', $availability[$product->id] > 0);
        }

        return $products;
    }
}

<?php

namespace App\Services\customers;

use App\Models\Customer;
use App\Models\Product;
use App\Models\WishList;
use Illuminate\Database\Eloquent\Collection;

class WishListService
{
    public function __construct(private readonly ProductService $productService) {}

    /**
     * @return Collection<int, WishList>
     */
    public function index(Customer $customer): Collection
    {
        $items = WishList::query()
            ->where('customer_id', $customer->id)
            ->whereHas('product', fn ($query) => $query->customerVisible())
            ->with(['product.category', 'product.productImages'])
            ->latest('id')
            ->get();
        $this->productService->forCustomers(new Collection($items->pluck('product')->filter()->all()));

        return $items;
    }

    /**
     * @return array{wish_list: WishList, created: bool}
     */
    public function store(Customer $customer, int $productId): array
    {
        Product::query()->customerVisible()->whereKey($productId)->firstOrFail();
        $wishList = WishList::query()->firstOrCreate([
            'customer_id' => $customer->id,
            'products_id' => $productId,
        ]);

        $wishList->load('product');
        $this->productService->forCustomers(new Collection([$wishList->product]));

        return [
            'wish_list' => $wishList,
            'created' => $wishList->wasRecentlyCreated,
        ];
    }

    /**
     * Removes one of the customer's own wishlist rows; false when none matches.
     */
    public function destroy(Customer $customer, int $wishListId): bool
    {
        return WishList::query()
            ->whereKey($wishListId)
            ->where('customer_id', $customer->id)
            ->delete() > 0;
    }
}

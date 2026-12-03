<?php

namespace App\Services\customers;

use App\Models\Customer;
use App\Models\Product;
use App\Models\WishList;
use Illuminate\Database\Eloquent\Collection;

class WishListService
{
    /**
     * @return Collection<int, WishList>
     */
    public function index(Customer $customer): Collection
    {
        return WishList::query()
            ->where('customer_id', $customer->id)
            ->whereHas('product', fn ($query) => $query->customerVisible())
            ->with('product')
            ->latest('id')
            ->get();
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

        return [
            'wish_list' => $wishList,
            'created' => $wishList->wasRecentlyCreated,
        ];
    }
}

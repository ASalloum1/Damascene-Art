<?php

namespace App\Services\customers;

use App\Models\Customer;
use App\Models\WishList;

class WishListService
{
    /**
     * @return array{wish_list: WishList, created: bool}
     */
    public function store(Customer $customer, int $productId): array
    {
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

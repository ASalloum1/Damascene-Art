<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\WishList;
use Illuminate\Http\Request;

/**
 * A product on the wish list of a customer.
 *
 * @mixin WishList
 */
class WishListItemResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'customer_id' => $this->customer_id,
            'products_id' => $this->products_id,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            'product' => ProductRecordResource::make($this->product)->resolve(),
        ];
    }
}

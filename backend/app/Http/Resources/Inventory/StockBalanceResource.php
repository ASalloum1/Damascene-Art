<?php

namespace App\Http\Resources\Inventory;

use App\Http\Resources\ApiResource;
use App\Models\StoreStockBalance;
use Illuminate\Http\Request;

/** @mixin StoreStockBalance */
class StockBalanceResource extends ApiResource
{
    /** @param  int  $awaited  pieces that open orders miss at this place */
    public function __construct(StoreStockBalance $balance, private readonly int $awaited = 0)
    {
        parent::__construct($balance);
    }

    public function toArray(Request $request): array
    {
        return [
            'store_id' => $this->store_id,
            'product_id' => $this->product_id,
            'product_name' => $this->product->name,
            'store_name' => $this->store->name,
            'quantity' => (int) $this->quantity,
            'reserved_quantity' => (int) $this->reserved_quantity,
            'available_quantity' => $this->availableQuantity(),
            'awaited_quantity' => $this->awaited,
        ];
    }
}

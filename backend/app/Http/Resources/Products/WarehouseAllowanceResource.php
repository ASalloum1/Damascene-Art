<?php

namespace App\Http\Resources\Products;

use App\Http\Resources\ApiResource;
use App\Models\OnlineWarehouseAllowance;
use App\Models\Product;
use App\Models\StoreStockBalance;
use Illuminate\Http\Request;

/**
 * A product in the central warehouse, with how much of it the online store may sell.
 *
 * @mixin Product
 */
class WarehouseAllowanceResource extends ApiResource
{
    public function __construct(
        Product $product,
        private readonly ?StoreStockBalance $balance,
        private readonly ?OnlineWarehouseAllowance $allowance,
    ) {
        parent::__construct($product);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'image' => $this->image,
            'category' => $this->category?->name,
            'warehouse_quantity' => (int) ($this->balance?->quantity ?? 0),
            /** @var int */
            'available_quantity' => $this->balance?->availableQuantity() ?? 0,
            /** @var int */
            'offered_quantity' => $this->allowance?->offeredQuantity($this->balance?->availableQuantity() ?? 0) ?? 0,
            'granted_quantity' => (int) ($this->allowance?->granted_quantity ?? 0),
            'consumed_quantity' => (int) ($this->allowance?->consumed_quantity ?? 0),
            /** @var int */
            'remaining_quantity' => $this->allowance?->remainingQuantity() ?? 0,
        ];
    }
}

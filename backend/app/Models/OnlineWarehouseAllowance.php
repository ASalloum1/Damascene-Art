<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OnlineWarehouseAllowance extends Model
{
    protected $fillable = [
        'product_id',
        'granted_quantity',
        'consumed_quantity',
    ];

    protected function casts(): array
    {
        return [
            'granted_quantity' => 'integer',
            'consumed_quantity' => 'integer',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function remainingQuantity(): int
    {
        return max(0, $this->granted_quantity - $this->consumed_quantity);
    }

    /** What the warehouse offers online now: the unsold part of the grant that is also available there. */
    public function offeredQuantity(int $warehouseAvailable): int
    {
        return max(0, min($warehouseAvailable, $this->remainingQuantity()));
    }
}

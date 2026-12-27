<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\OrderItemAllocation;
use App\Models\StockTransfer;
use Illuminate\Http\Request;

/**
 * Where an order's missing pieces are followed up (ADR 0064).
 *
 * @mixin StockTransfer
 */
class MissingTransferResource extends ApiResource
{
    /** @return array{id: int, reference: string, waiting: int, never_left: bool}|null */
    public static function of(OrderItemAllocation $allocation): ?array
    {
        return $allocation->missingTransfer ? self::make($allocation->missingTransfer)->resolve() : null;
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference(),
            'waiting' => $this->outstandingQuantity(),
            // The place reported them missing itself, so nothing is on its way.
            'never_left' => $this->neverLeft(),
        ];
    }
}

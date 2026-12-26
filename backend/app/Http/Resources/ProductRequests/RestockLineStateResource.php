<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Models\ProductRequest;
use Illuminate\Http\Request;

/** @mixin ProductRequest */
class RestockLineStateResource extends ApiResource
{
    /** @param bool $replayed whether this answers a request that was already done */
    public function __construct(ProductRequest $line, private readonly bool $replayed)
    {
        parent::__construct($line);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'status' => $this->status,
            'close_reason' => $this->restock_close_reason,
            'closed_quantity' => $this->restock_closed_quantity === null ? null : (int) $this->restock_closed_quantity,
            'replayed' => $this->replayed,
        ];
    }
}

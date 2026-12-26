<?php

namespace App\Http\Resources\ProductRequests;

use App\Models\Category;
use App\Models\ProductRequest;
use App\Support\RestockProgress;
use Illuminate\Http\Request;

/**
 * One product of a restock request: a product request of its own, with what was sent for it so far.
 *
 * @mixin ProductRequest
 */
class RestockLineResource extends ProductRequestResource
{
    /** @param array<string, mixed> $proposal */
    public function __construct(
        ProductRequest $line,
        array $proposal,
        ?Category $productCategory,
        ?Category $proposedCategory,
        ?int $previewQuantity,
        private readonly int $currentBalance,
    ) {
        parent::__construct($line, $proposal, $productCategory, $proposedCategory, $previewQuantity);
    }

    public function toArray(Request $request): array
    {
        $closedQuantity = $this->restock_closed_quantity === null ? null : (int) $this->restock_closed_quantity;
        $progress = RestockProgress::fromAllocations($this->restockAllocations);

        return [
            ...parent::toArray($request),
            'current_balance' => $this->currentBalance,
            'close_reason' => $this->restock_close_reason,
            'closed_quantity' => $closedQuantity,
            'allocations' => RestockAllocationResource::collection($this->restockAllocations)->resolve(),
            'events' => RestockEventResource::collection($this->restockEvents)->resolve(),
            'transferred_quantity' => $progress['transferred'],
            'received_quantity' => $progress['received'],
            'outstanding_quantity' => $progress['outstanding'],
            'remaining_quantity' => $this->quantity === null
                ? null
                : max(0, (int) $this->quantity - $progress['received'] - $progress['outstanding'] - (int) $closedQuantity),
        ];
    }
}

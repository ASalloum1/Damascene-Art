<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\CustomerReturnVisitItem;
use App\Models\ProductCart;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * A line of an order and which of its units may still come back.
 *
 * @mixin ProductCart
 */
class ReturnableLineResource extends ApiResource
{
    /**
     * @param  list<int>  $acceptedOrdinals  units that a branch already took back
     * @param  Collection<int, CustomerReturnVisitItem>  $promisesByOrdinal  open promises to bring a unit later
     */
    public function __construct(ProductCart $line, private readonly array $acceptedOrdinals, private readonly Collection $promisesByOrdinal)
    {
        parent::__construct($line);
    }

    public function toArray(Request $request): array
    {
        $snapshot = $this->product_snapshot;
        $units = [];
        for ($ordinal = 1; $ordinal <= (int) $this->count; $ordinal++) {
            $units[] = [
                'unit_ordinal' => $ordinal,
                'gross_unit_amount' => (float) $snapshot['price'],
                'refundable_amount' => (float) $snapshot['refundable_unit_prices'][$ordinal - 1],
                'available_for_return' => ! in_array($ordinal, $this->acceptedOrdinals, true)
                    && ! $this->promisesByOrdinal->has($ordinal),
                /** @var int|null */
                'open_promise_item_id' => $this->promisesByOrdinal->get($ordinal)?->id,
            ];
        }

        return [
            'product_cart_id' => (int) $this->id,
            'quantity' => (int) $this->count,
            'snapshot' => [
                /** @var int */
                'product_id' => $snapshot['product_id'] ?? $snapshot['id'] ?? $this->product_id,
                /** @var string|null */
                'code' => $snapshot['code'] ?? null,
                /** @var string|null */
                'name' => $snapshot['name'] ?? null,
                /** @var string|null */
                'image' => $snapshot['image'] ?? null,
                'price' => (float) $snapshot['price'],
                /** @var array{id: int, name: string}|string|null */
                'category' => $snapshot['category'] ?? null,
                /** @var array{id: int, name: string}|null */
                'store' => $snapshot['store'] ?? null,
                /** @var string|null */
                'specifications' => $snapshot['specifications'] ?? null,
            ],
            'units' => $units,
        ];
    }
}

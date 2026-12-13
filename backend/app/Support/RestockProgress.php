<?php

namespace App\Support;

use App\Models\RestockRequestAllocation;
use Illuminate\Support\Collection;

final class RestockProgress
{
    /**
     * What a restock line's transfers sent, received and still owe. A cancelled transfer never left
     * its sender (16.7), so it counts toward none of them.
     *
     * @param  Collection<int, RestockRequestAllocation>  $allocations
     * @return array{transferred:int,received:int,outstanding:int}
     */
    public static function fromAllocations(Collection $allocations): array
    {
        return [
            'transferred' => self::live($allocations)->sum(fn (RestockRequestAllocation $allocation): int => (int) $allocation->quantity),
            'received' => $allocations->sum(fn (RestockRequestAllocation $allocation): int => (int) $allocation->transfer->received_quantity),
            'outstanding' => $allocations->sum(fn (RestockRequestAllocation $allocation): int => $allocation->transfer->outstandingQuantity()),
        ];
    }

    /**
     * @param  Collection<int, RestockRequestAllocation>  $allocations
     * @return Collection<int, RestockRequestAllocation>
     */
    public static function live(Collection $allocations): Collection
    {
        return $allocations->reject(fn (RestockRequestAllocation $allocation): bool => $allocation->transfer->status === 'cancelled');
    }
}

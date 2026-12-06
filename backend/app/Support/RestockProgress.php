<?php

namespace App\Support;

use App\Models\RestockRequestAllocation;
use Illuminate\Support\Collection;

final class RestockProgress
{
    /**
     * @param  Collection<int, RestockRequestAllocation>  $allocations
     * @return array{received:int,outstanding:int}
     */
    public static function fromAllocations(Collection $allocations): array
    {
        return [
            'received' => $allocations->sum(fn (RestockRequestAllocation $allocation): int => (int) $allocation->transfer->received_quantity),
            'outstanding' => $allocations->sum(fn (RestockRequestAllocation $allocation): int => $allocation->transfer->outstandingQuantity()),
        ];
    }
}

<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\CustomerReturnRequest;
use App\Models\CustomerReturnVisit;
use App\Services\online\NoDefectRefusalCounts;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/** @mixin CustomerReturnRequest */
class ManagerReturnRequestResource extends ApiResource
{
    /**
     * @param  Collection<int, CustomerReturnVisit>  $visits
     * @param  array<int, int>  $noDefectRefusals  the list's preloaded counts (#303)
     */
    public function __construct(
        CustomerReturnRequest $returnRequest,
        private readonly float $totalPaid,
        private readonly Collection $visits,
        private readonly array $noDefectRefusals,
    ) {
        parent::__construct($returnRequest);
    }

    public function toArray(Request $request): array
    {
        $customerUser = $this->customer?->user;

        return [
            ...CustomerReturnRequestResource::make($this->resource)->resolve(),
            'order' => [
                'id' => (int) $this->cart_id,
                'order_number' => $this->order?->order_number,
            ],
            'customer' => $customerUser ? [
                'name' => trim($customerUser->first_name.' '.$customerUser->last_name),
                'phone' => $customerUser->phone,
                'email' => $customerUser->email,
                'no_defect_refusals' => NoDefectRefusalCounts::of($this->customer_id, $this->noDefectRefusals),
            ] : null,
            'total_actual_paid' => $this->totalPaid,
            'visits' => $this->visits->map(fn (CustomerReturnVisit $visit): array => [
                'id' => (int) $visit->id,
                'store' => $visit->store ? ['id' => (int) $visit->store->id, 'name' => $visit->store->name] : null,
                'actual_paid' => (float) $visit->actual_paid,
                'confirmed_at' => $visit->confirmed_at?->toISOString(),
            ])->values()->all(),
        ];
    }
}

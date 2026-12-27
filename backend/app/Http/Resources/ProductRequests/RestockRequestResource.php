<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Stores\StoreRefResource;
use App\Models\RestockRequest;
use Illuminate\Http\Request;

/** @mixin RestockRequest */
class RestockRequestResource extends ApiResource
{
    /** @param list<array<string, mixed>> $lines */
    public function __construct(RestockRequest $restockRequest, private readonly array $lines)
    {
        parent::__construct($restockRequest);
    }

    public function toArray(Request $request): array
    {
        $statuses = collect($this->lines)->pluck('status')->unique();

        return [
            'id' => 'restock-'.$this->id,
            'number' => $this->request_number,
            'type' => 'restock',
            /**
             * The status of its lines, or `mixed` when they differ.
             *
             * @var string
             */
            'status' => $statuses->count() === 1 ? $statuses->first() : 'mixed',
            'requester' => ['id' => $this->requester_id, 'name' => $this->requester_name],
            'store' => StoreRefResource::make($this->store)->resolve(),
            /** @var list<RestockLineResource> */
            'lines' => $this->lines,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

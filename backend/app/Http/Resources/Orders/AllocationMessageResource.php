<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\OrderFulfillmentMessage;
use Illuminate\Http\Request;

/**
 * A message about one piece of an order, inside that piece.
 *
 * @mixin OrderFulfillmentMessage
 */
class AllocationMessageResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'sender' => $this->actor_name,
            'body' => $this->body,
            'created_at' => $this->created_at,
        ];
    }
}

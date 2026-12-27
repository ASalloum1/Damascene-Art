<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\OrderFulfillmentMessage;
use Illuminate\Http\Request;

/** @mixin OrderFulfillmentMessage */
class FulfillmentMessageResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'allocation_id' => $this->order_item_allocation_id,
            'sender_user_id' => $this->actor_user_id,
            'sender_name' => $this->actor_name,
            'body' => $this->body,
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}

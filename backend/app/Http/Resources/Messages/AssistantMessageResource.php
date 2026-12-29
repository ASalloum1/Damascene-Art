<?php

namespace App\Http\Resources\Messages;

use App\Http\Resources\ApiResource;
use App\Services\assistant\MessageToTeam;
use Illuminate\Http\Request;

/**
 * A draft the customer can review and send from Contact us.
 *
 * @mixin MessageToTeam
 */
class AssistantMessageResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'subject' => $this->subject,
            'message' => $this->message,
            'order_id' => $this->order?->id,
            // The contact form offers the product photo as a removable attachment.
            'product_id' => $this->productId,
        ];
    }
}

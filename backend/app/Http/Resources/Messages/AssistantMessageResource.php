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
            // The product in the order, including when it no longer has a catalogue entry.
            ...($this->lineId === null ? [] : ['line_id' => $this->lineId]),
            // Pressing a row needs no further question. The unlinked draft also serves "None of these".
            ...($this->choice === null ? [] : [
                /** @var array{topic:string,ready:string,rows:list<array{order_id:int,line_id:int|null,subject:string,preview:array{name:string,image:string|null,order_number:string,status:string,delivered_at:string|null}}>} */
                'choice' => $this->choice,
            ]),
        ];
    }
}

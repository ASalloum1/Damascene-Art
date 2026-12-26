<?php

namespace App\Http\Resources\Messages;

use App\Http\Resources\ApiResource;
use App\Models\ContactUs;
use Illuminate\Http\Request;

/**
 * A contact message as its customer gets it back after sending.
 *
 * @mixin ContactUs
 */
class SentContactMessageResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'customer_id' => $this->customer_id,
            'store_id' => $this->store_id,
            'subject' => $this->subject,
            'message' => $this->message,
            'description' => $this->description,
            'type' => $this->type,
            'status' => $this->status,
            'is_read' => $this->is_read,
            'updated_at' => $this->updated_at,
            'created_at' => $this->created_at,
            'id' => $this->id,
        ];
    }
}

<?php

namespace App\Http\Resources\ProductRequests;

use App\Http\Resources\ApiResource;
use App\Models\RestockRequestEvent;
use Illuminate\Http\Request;

/** @mixin RestockRequestEvent */
class RestockEventResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'action' => $this->action,
            'actor_name' => $this->actor_name,
            'reason' => $this->reason,
            'at' => $this->created_at?->toIso8601String(),
        ];
    }
}

<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\Cart;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * One of the customer's orders under an answer of the assistant: which one it is and where it stands (#199).
 *
 * @mixin Cart
 */
class AssistantOrderResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'order_number' => ApiPresenter::orderNumber($this->resource),
            'status' => ApiPresenter::normalizeOrderStatus($this->status),
            'placed_at' => $this->placed_at ?? $this->created_at,
        ];
    }
}

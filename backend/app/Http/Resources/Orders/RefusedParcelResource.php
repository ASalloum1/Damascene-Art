<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\OrderRefusal;
use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * A refused order on its way back, as the store that reads it may handle it.
 *
 * @mixin OrderRefusal
 */
class RefusedParcelResource extends ApiResource
{
    public function __construct(OrderRefusal $refusal, private readonly Store $viewer)
    {
        parent::__construct($refusal);
    }

    public function toArray(Request $request): array
    {
        $agreed = $this->cart->shipping?->agreed_shipping_price;
        $own = (int) $this->destination_store_id === (int) $this->viewer->id;

        return [
            'agreed_shipping_price' => $agreed === null ? null : number_format((float) $agreed, 2, '.', ''),
            'courier_paid_max' => OrderRefusal::COURIER_PAID_MAX,
            'courier_paid' => $own ? $this->courierPaid() : null,
            'order_id' => (int) $this->cart_id,
            'order_number' => ApiPresenter::orderNumber($this->cart),
            ...OrderRefusalResource::make($this->resource)->resolve(),
            'can_receive' => ! $this->received_at && $own,
        ];
    }
}

<?php

namespace App\Http\Resources\Orders;

use App\Models\Shipping;
use Illuminate\Http\Request;

/** @mixin Shipping */
class CustomerOrderShippingResource extends OrderShippingResource
{
    /** @param  string  $orderStatus  the normalized status of the order */
    public function __construct(
        Shipping $shipping,
        private readonly string $orderStatus,
    ) {
        parent::__construct($shipping);
    }

    public function toArray(Request $request): array
    {
        $isSent = in_array($this->orderStatus, ['shipped', 'completed', 'returned'], true);
        $agreedPrice = ! $isSent || $this->agreed_shipping_price === null ? null : (float) $this->agreed_shipping_price;

        return [
            ...parent::toArray($request),
            // Named once the parcel is sent.
            'agreed_shipping_price' => $agreedPrice,
            'pay_courier_separately' => $agreedPrice !== null && $this->shipping_fee === null,
        ];
    }
}

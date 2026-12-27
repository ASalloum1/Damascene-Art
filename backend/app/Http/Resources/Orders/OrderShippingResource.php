<?php

namespace App\Http\Resources\Orders;

use App\Http\Resources\ApiResource;
use App\Models\Shipping;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin Shipping */
class OrderShippingResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'recipient_name' => $this->recipient_name,
            'recipient_phone' => $this->recipient_phone,
            'country' => $this->country,
            'street' => $this->street,
            'city' => $this->city,
            'zip_code' => $this->zip_code,
            'shipping_type' => ApiPresenter::normalizeShippingType($this->shipping_type),
            'shipping_type_label' => ApiPresenter::shippingTypeLabel($this->shipping_type),
            'wrapping_type' => $this->wrapping_type === null ? null : ApiPresenter::normalizeWrappingType($this->wrapping_type),
            'wrapping_type_label' => $this->wrapping_type === null ? null : ApiPresenter::wrappingTypeLabel($this->wrapping_type),
            'shipping_fee' => $this->shipping_fee === null ? null : (float) $this->shipping_fee,
            'agreed_shipping_price' => $this->agreed_shipping_price === null ? null : (float) $this->agreed_shipping_price,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

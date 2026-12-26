<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;
use App\Models\Shipping;

class ShipOrderRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'agreed_shipping_price' => ['bail', 'required', 'numeric', 'decimal:0,2', 'gt:0', 'max:'.Shipping::MAX_AGREED_SHIPPING_PRICE],
        ];
    }
}

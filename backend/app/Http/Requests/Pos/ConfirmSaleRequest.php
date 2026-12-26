<?php

namespace App\Http\Requests\Pos;

use App\Models\Coupon;

class ConfirmSaleRequest extends DraftRevisionRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'confirmation_key' => ['required', 'uuid'],
            'prices' => ['present', 'array'],
            'prices.*.product_id' => ['required', 'integer', 'distinct'],
            'prices.*.unit_price' => ['required', 'numeric', 'min:0', 'decimal:0,2'],
            'final_total' => ['nullable', 'numeric', 'min:0', 'decimal:0,2'],
            'coupon_code' => ['nullable', 'string', Coupon::CODE_RULE],
        ];
    }
}

<?php

namespace App\Http\Requests\Pos;

use App\Models\Coupon;

class DraftCouponRequest extends DraftRevisionRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'coupon_code' => ['present', 'nullable', 'string', Coupon::CODE_RULE],
        ];
    }
}

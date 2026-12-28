<?php

namespace App\Http\Requests\Coupons;

use App\Models\Coupon;

class StoreCouponRequest extends CouponRequest
{
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'code' => ['required', 'string', Coupon::CODE_RULE, $this->uniqueCode()],
            'type' => ['required', 'in:fixed,percentage'],
            /** From 1 to 100 for a percentage. */
            'value' => $this->valueRules($this->input('type')),
            'audience' => ['required', 'in:public,vip'],
            'customer_ids' => ['exclude_unless:audience,vip', 'required', 'array', 'size:1'],
            'customer_ids.*' => ['integer', 'exists:customers,id'],
            'is_active' => ['nullable', 'boolean'],
        ];
    }
}

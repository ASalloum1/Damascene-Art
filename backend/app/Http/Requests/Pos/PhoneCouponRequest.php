<?php

namespace App\Http\Requests\Pos;

use App\Models\Coupon;
use Illuminate\Foundation\Http\FormRequest;

class PhoneCouponRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'generation' => ['required', 'integer', 'min:1'],
            'revision' => ['required', 'integer', 'min:0'],
            'coupon_code' => ['present', 'nullable', 'string', Coupon::CODE_RULE],
        ];
    }
}

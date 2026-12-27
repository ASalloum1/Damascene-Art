<?php

namespace App\Http\Resources\Coupons;

use App\Http\Resources\ApiResource;
use App\Models\Coupon;
use App\Models\SpecialCoupon;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * A public coupon, or a coupon of one customer (`vip`).
 *
 * @mixin SpecialCoupon
 */
class CouponResource extends ApiResource
{
    public function __construct(
        Coupon|SpecialCoupon $coupon,
        private readonly string $audience,
    ) {
        parent::__construct($coupon);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'resource_type' => $this->audience,
            'name' => $this->name,
            'code' => $this->code,
            'type' => $this->type,
            'value' => (float) $this->value,
            'audience' => $this->audience,
            'customer_ids' => $this->audience === 'vip' ? [$this->customer_id] : [],
            'customers' => $this->audience === 'vip' && $this->customer?->user ? [[
                'id' => $this->customer_id,
                'name' => ApiPresenter::fullName($this->customer->user->first_name, $this->customer->user->last_name),
            ]] : [],
            'is_active' => (bool) $this->is_active,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}

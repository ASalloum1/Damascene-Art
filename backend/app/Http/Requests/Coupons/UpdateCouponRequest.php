<?php

namespace App\Http\Requests\Coupons;

use App\Models\Coupon;
use App\Models\SpecialCoupon;
use App\Services\backoffice\BackofficeService;

class UpdateCouponRequest extends CouponRequest
{
    private Coupon|SpecialCoupon $stored;

    protected function prepareForValidation(): void
    {
        $this->stored = app(BackofficeService::class)->findCoupon($this->route('audience'), (int) $this->route('coupon'));

        // Switching to a percentage keeps the stored value, so it must fit the percentage rule too.
        if ($this->input('type') === 'percentage') {
            $this->mergeIfMissing(['value' => (float) $this->stored->value]);
        }
    }

    public function rules(): array
    {
        $stored = $this->stored;

        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'code' => ['sometimes', 'string', Coupon::CODE_RULE, $this->uniqueCode($this->route('audience'), $stored->id)],
            'type' => ['sometimes', 'in:fixed,percentage'],
            /** From 1 to 100 for a percentage. */
            'value' => ['sometimes', ...$this->valueRules($this->input('type', $stored->type))],
            /** Only for a VIP coupon. */
            'customer_ids' => $this->route('audience') === 'vip' ? ['sometimes', 'array', 'size:1'] : ['exclude'],
            'customer_ids.*' => ['integer', 'exists:customers,id'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}

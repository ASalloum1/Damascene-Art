<?php

namespace App\Http\Requests\Coupons;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\BackofficeService;
use Closure;
use Illuminate\Validation\Rule;

abstract class CouponRequest extends ApiFormRequest
{
    /**
     * @return array<int, mixed>
     */
    protected function valueRules(mixed $type): array
    {
        return ['required', 'numeric', 'gt:0', Rule::when($type === 'percentage', ['min:1', 'max:100'])];
    }

    /**
     * A code names one coupon, public or VIP, so a customer's code never matches two.
     */
    protected function uniqueCode(?string $exceptAudience = null, ?int $exceptId = null): Closure
    {
        return /** No other coupon may have it. */ function (string $attribute, mixed $value, Closure $fail) use ($exceptAudience, $exceptId): void {
            if (is_string($value) && app(BackofficeService::class)->couponCodeTaken($value, $exceptAudience, $exceptId)) {
                $fail('This coupon code is already in use.');
            }
        };
    }
}

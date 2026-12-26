<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Coupon;
use App\Services\backoffice\BackofficeService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Coupon endpoints shared by the admin and the online manager, who hold the
 * same coupon rights (#59). The using controller provides
 * $this->backofficeService, respond() and validateApiRequest().
 *
 * @property-read BackofficeService $backofficeService
 */
trait ManagesCoupons
{
    public function coupons(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'coupons' => $this->backofficeService->coupons(),
        ], 'Coupons retrieved successfully.', 'Unable to retrieve coupons right now.');
    }

    public function couponCustomers(): JsonResponse
    {
        return $this->respond(fn (): array => [
            'customers' => $this->backofficeService->couponCustomers(),
        ], 'Customers retrieved successfully.', 'Unable to retrieve customers right now.');
    }

    public function storeCoupon(Request $request): JsonResponse
    {
        return $this->respond(function () use ($request): array {
            $data = $this->validateApiRequest($request, [
                'name' => ['required', 'string', 'max:255'],
                'code' => ['required', 'string', Coupon::CODE_RULE, $this->uniqueCouponCode()],
                'type' => ['required', 'in:fixed,percentage'],
                /** At most 100 for a percentage. */
                'value' => $this->couponValueRules($request->input('type')),
                'audience' => ['required', 'in:public,vip'],
                'customer_ids' => ['exclude_unless:audience,vip', 'required', 'array', 'size:1'],
                'customer_ids.*' => ['integer', 'exists:customers,id'],
                'is_active' => ['nullable', 'boolean'],
            ]);

            return [
                'coupon' => $this->backofficeService->createCoupon($request->user()->admin, $data, $request->user()),
            ];
        }, 'Coupon created successfully.', 'Unable to create coupon right now.', 201);
    }

    public function updateCoupon(Request $request, string $audience, int $coupon): JsonResponse
    {
        return $this->respond(function () use ($request, $audience, $coupon): array {
            $stored = $this->backofficeService->findCoupon($audience, $coupon);

            // Switching to a percentage keeps the stored value, so it must fit the percentage rule too.
            if ($request->input('type') === 'percentage') {
                $request->mergeIfMissing(['value' => (float) $stored->value]);
            }

            $data = $this->validateApiRequest($request, [
                'name' => ['sometimes', 'string', 'max:255'],
                'code' => ['sometimes', 'string', Coupon::CODE_RULE, $this->uniqueCouponCode($audience, $stored->id)],
                'type' => ['sometimes', 'in:fixed,percentage'],
                /** At most 100 for a percentage. */
                'value' => ['sometimes', ...$this->couponValueRules($request->input('type', $stored->type))],
                /** Only for a VIP coupon. */
                'customer_ids' => $audience === 'vip' ? ['sometimes', 'array', 'size:1'] : ['exclude'],
                'customer_ids.*' => ['integer', 'exists:customers,id'],
                'is_active' => ['sometimes', 'boolean'],
            ]);

            return [
                'coupon' => $this->backofficeService->updateCoupon($audience, $coupon, $data, $request->user()->admin),
            ];
        }, 'Coupon updated successfully.', 'Unable to update coupon right now.');
    }

    public function destroyCoupon(string $audience, int $coupon): JsonResponse
    {
        return $this->respond(function () use ($audience, $coupon): array {
            $this->backofficeService->deleteCoupon($audience, $coupon);

            return [];
        }, 'Coupon deleted successfully.', 'Unable to delete coupon right now.');
    }

    /**
     * @return array<int, mixed>
     */
    private function couponValueRules(mixed $type): array
    {
        return ['required', 'numeric', 'gt:0', Rule::when($type === 'percentage', ['max:100'])];
    }

    /**
     * A code names one coupon, public or VIP, so a customer's code never matches two.
     */
    private function uniqueCouponCode(?string $exceptAudience = null, ?int $exceptId = null): Closure
    {
        return /** No other coupon may have it. */ function (string $attribute, mixed $value, Closure $fail) use ($exceptAudience, $exceptId): void {
            if (is_string($value) && $this->backofficeService->couponCodeTaken($value, $exceptAudience, $exceptId)) {
                $fail('This coupon code is already in use.');
            }
        };
    }
}

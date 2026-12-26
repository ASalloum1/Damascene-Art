<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Requests\Coupons\StoreCouponRequest;
use App\Http\Requests\Coupons\UpdateCouponRequest;
use App\Services\backoffice\BackofficeService;
use Illuminate\Http\JsonResponse;

/**
 * Coupon endpoints shared by the admin and the online manager, who hold the
 * same coupon rights (#59). The using controller provides
 * $this->backofficeService and respond().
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

    public function storeCoupon(StoreCouponRequest $request): JsonResponse
    {
        return $this->respond(fn (): array => [
            'coupon' => $this->backofficeService->createCoupon($request->user()->admin, $request->validated(), $request->user()),
        ], 'Coupon created successfully.', 'Unable to create coupon right now.', 201);
    }

    public function updateCoupon(UpdateCouponRequest $request, string $audience, int $coupon): JsonResponse
    {
        return $this->respond(fn (): array => [
            'coupon' => $this->backofficeService->updateCoupon($audience, $coupon, $request->validated(), $request->user()->admin),
        ], 'Coupon updated successfully.', 'Unable to update coupon right now.');
    }

    public function destroyCoupon(string $audience, int $coupon): JsonResponse
    {
        return $this->respond(function () use ($audience, $coupon): array {
            $this->backofficeService->deleteCoupon($audience, $coupon);

            return [];
        }, 'Coupon deleted successfully.', 'Unable to delete coupon right now.');
    }
}

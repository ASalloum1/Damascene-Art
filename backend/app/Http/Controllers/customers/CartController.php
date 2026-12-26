<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\ApplyCouponRequest;
use App\Http\Requests\customers\GetLatestOrdersRequest;
use App\Http\Resources\Carts\CartLineResource;
use App\Http\Resources\Carts\CartResource;
use App\Models\Customer;
use App\Services\customers\CartService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CartController extends Controller
{
    public function __construct(
        private readonly CartService $cartService,
    ) {}

    public function showInProgress(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            $cart = $this->cartService->inProgressCart($customer);
            $shown = $cart ? CartResource::make($cart)->resolve() : null;

            return response()->json([
                'message' => $cart
                    ? 'In progress cart retrieved successfully.'
                    : 'No in progress cart found.',
                'data' => [
                    'cart' => $shown,
                    /** @var list<CartLineResource> */
                    'product_carts' => $shown['product_carts'] ?? [],
                ],
            ]);
        }, 'Unable to retrieve in progress cart right now.', 'In progress cart retrieval failed.');
    }

    public function indexLatestOrders(GetLatestOrdersRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            $orders = $this->cartService->latestOrders(
                $customer,
                $request->integer('limit', 3),
            );

            return response()->json([
                'message' => $orders->isNotEmpty()
                    ? 'Latest orders retrieved successfully.'
                    : 'No previous orders found.',
                'data' => [
                    'orders' => $orders,
                ],
            ]);
        }, 'Unable to retrieve latest orders right now.', 'Latest orders retrieval failed.');
    }

    public function applyCoupon(ApplyCouponRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            $cart = $this->cartService->applyCoupon(
                $customer,
                $request->string('code')->toString(),
            );

            if (! $cart) {
                return response()->json([
                    'message' => 'No in progress cart found.',
                ], 404);
            }

            $shown = CartResource::make($cart)->resolve();

            return response()->json([
                'message' => 'Coupon applied successfully.',
                'data' => [
                    'cart' => $shown,
                    'product_carts' => $shown['product_carts'],
                ],
            ]);
        }, 'Unable to apply coupon right now.', 'Cart coupon apply failed.', translateHttpExceptions: true);
    }

    public function removeCoupon(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            $cart = $this->cartService->removeCoupon($customer);

            if (! $cart) {
                return response()->json([
                    'message' => 'No in progress cart found.',
                ], 404);
            }

            $shown = CartResource::make($cart)->resolve();

            return response()->json([
                'message' => 'Coupon removed successfully.',
                'data' => [
                    'cart' => $shown,
                    'product_carts' => $shown['product_carts'],
                ],
            ]);
        }, 'Unable to remove coupon right now.', 'Cart coupon removal failed.');
    }

    public function indexRateFeedbacks(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Cart rates and feedback retrieved successfully.',
                'data' => [
                    'carts' => $this->cartService->customerRateFeedbacks($request->user()->customer),
                ],
            ]);
        }, 'Unable to retrieve cart rates and feedback right now.', 'Cart rate and feedback retrieval failed.');
    }
}

<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\ApplyCouponRequest;
use App\Http\Requests\customers\GetLatestOrdersRequest;
use App\Models\Customer;
use App\Services\customers\CartService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class CartController extends Controller
{
    public function __construct(
        private readonly CartService $cartService,
    ) {
    }

    public function showInProgress(Request $request): JsonResponse
    {
        try {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            $cart = $this->cartService->inProgressCart($customer);
            $productCarts = $cart?->productCarts ?? collect();

            return response()->json([
                'message' => $cart
                    ? 'In progress cart retrieved successfully.'
                    : 'No in progress cart found.',
                'data' => [
                    'cart' => $cart,
                    'product_carts' => $productCarts,
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('In progress cart retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve in progress cart right now.',
            ], 500);
        }
    }

    public function indexLatestOrders(GetLatestOrdersRequest $request): JsonResponse
    {
        try {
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
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Latest orders retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve latest orders right now.',
            ], 500);
        }
    }

    public function applyCoupon(ApplyCouponRequest $request): JsonResponse
    {
        try {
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

            return response()->json([
                'message' => 'Coupon applied successfully.',
                'data' => [
                    'cart' => $cart,
                    'product_carts' => $cart->productCarts,
                ],
            ]);
        } catch (HttpException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], $exception->getStatusCode());
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Cart coupon apply failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to apply coupon right now.',
            ], 500);
        }
    }

    public function indexRateFeedbacks(Request $request): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Cart rates and feedback retrieved successfully.',
                'data' => [
                    'carts' => $this->cartService->allRateFeedbacks(),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Cart rate and feedback retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve cart rates and feedback right now.',
            ], 500);
        }
    }
}

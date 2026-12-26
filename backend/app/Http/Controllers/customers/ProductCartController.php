<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\IncrementProductCartRequest;
use App\Http\Requests\customers\StoreProductCartRequest;
use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\customers\ProductCartService;
use Illuminate\Http\JsonResponse;

class ProductCartController extends Controller
{
    public function __construct(
        private readonly ProductCartService $productCartService,
    ) {}

    public function increment(IncrementProductCartRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->productCartService->increment(
                $request->user()->customer,
                $request->integer('product_cart_id'),
            );

            if (! $result) {
                return response()->json([
                    'message' => 'Product cart row not found for your in progress cart.',
                ], 404);
            }

            return response()->json([
                'message' => 'Product cart quantity increased successfully.',
                'data' => [
                    /** @var Cart */
                    'cart' => $result['cart'],
                    /** @var ProductCart */
                    'product_cart' => $result['product_cart'],
                ],
            ]);
        }, 'Unable to increase product cart quantity right now.', 'Product cart increment failed.', translateModelNotFound: true);
    }

    public function destroy(IncrementProductCartRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->productCartService->delete(
                $request->user()->customer,
                $request->integer('product_cart_id'),
            );

            if (! $result) {
                return response()->json([
                    'message' => 'Product cart row not found for your in progress cart.',
                ], 404);
            }

            return response()->json([
                'message' => 'Product removed from cart successfully.',
                'data' => [
                    /** @var Cart */
                    'cart' => $result['cart'],
                    'product_cart' => null,
                ],
            ]);
        }, 'Unable to delete product from cart right now.', 'Product cart delete failed.');
    }

    public function decrement(IncrementProductCartRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->productCartService->decrement(
                $request->user()->customer,
                $request->integer('product_cart_id'),
            );

            if (! $result) {
                return response()->json([
                    'message' => 'Product cart row not found for your in progress cart.',
                ], 404);
            }

            return response()->json([
                'message' => $result['product_cart']
                    ? 'Product cart quantity decreased successfully.'
                    : 'Product removed from cart successfully.',
                'data' => [
                    /** @var Cart */
                    'cart' => $result['cart'],
                    /** @var ProductCart|null */
                    'product_cart' => $result['product_cart'],
                ],
            ]);
        }, 'Unable to decrease product cart quantity right now.', 'Product cart decrement failed.');
    }

    public function store(StoreProductCartRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->productCartService->store(
                $request->user()->customer,
                $request->integer('product_id'),
                max(1, $request->integer('count', 1)),
            );

            return response()->json([
                'message' => 'Product added to cart successfully.',
                'data' => [
                    /** @var Cart */
                    'cart' => $result['cart'],
                    /** @var ProductCart */
                    'product_cart' => $result['product_cart'],
                ],
            ], 201);
        }, 'Unable to add product to cart right now.', 'Product cart store failed.', translateModelNotFound: true);
    }
}

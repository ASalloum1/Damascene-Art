<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\IncrementProductCartRequest;
use App\Http\Requests\customers\StoreProductCartRequest;
use App\Services\customers\ProductCartService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class ProductCartController extends Controller
{
    public function __construct(
        private readonly ProductCartService $productCartService,
    ) {
    }

    public function increment(IncrementProductCartRequest $request): JsonResponse
    {
        try {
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
                    'cart' => $result['cart'],
                    'product_cart' => $result['product_cart'],
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Product cart increment failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to increase product cart quantity right now.',
            ], 500);
        }
    }

    public function destroy(IncrementProductCartRequest $request): JsonResponse
    {
        try {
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
                    'cart' => $result['cart'],
                    'product_cart' => null,
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Product cart delete failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to delete product from cart right now.',
            ], 500);
        }
    }

    public function decrement(IncrementProductCartRequest $request): JsonResponse
    {
        try {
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
                    'cart' => $result['cart'],
                    'product_cart' => $result['product_cart'],
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Product cart decrement failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to decrease product cart quantity right now.',
            ], 500);
        }
    }

    public function store(StoreProductCartRequest $request): JsonResponse
    {
        try {
            $result = $this->productCartService->store(
                $request->user()->customer,
                $request->integer('product_id'),
                max(1, $request->integer('count', 1)),
            );

            return response()->json([
                'message' => 'Product added to cart successfully.',
                'data' => [
                    'cart' => $result['cart'],
                    'product_cart' => $result['product_cart'],
                ],
            ], 201);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Product cart store failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to add product to cart right now.',
            ], 500);
        }
    }
}

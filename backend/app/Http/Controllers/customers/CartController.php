<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Services\customers\CartService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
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

            return response()->json([
                'message' => $cart
                    ? 'In progress cart retrieved successfully.'
                    : 'No in progress cart found.',
                'data' => [
                    'cart' => $cart,
                ],
            ]);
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

    public function indexRateFeedbacks(Request $request): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Cart rates and feedback retrieved successfully.',
                'data' => [
                    'carts' => $this->cartService->allRateFeedbacks(),
                ],
            ]);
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

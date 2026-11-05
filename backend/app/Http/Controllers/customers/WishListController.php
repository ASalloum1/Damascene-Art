<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreWishListRequest;
use App\Models\Customer;
use App\Services\customers\WishListService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class WishListController extends Controller
{
    public function __construct(
        private readonly WishListService $wishListService,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        try {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            return response()->json([
                'message' => 'Wishlist retrieved successfully.',
                'data' => [
                    'wish_lists' => $this->wishListService->index($customer),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Wishlist index failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve wishlist right now.',
            ], 500);
        }
    }

    public function store(StoreWishListRequest $request): JsonResponse
    {
        try {
            $result = $this->wishListService->store(
                $request->user()->customer,
                $request->integer('product_id'),
            );

            return response()->json([
                'message' => $result['created']
                    ? 'Product added to wishlist successfully.'
                    : 'Product is already in wishlist.',
                'data' => [
                    'wish_list' => $result['wish_list'],
                ],
            ], $result['created'] ? 201 : 200);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Wishlist store failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to add product to wishlist right now.',
            ], 500);
        }
    }
}

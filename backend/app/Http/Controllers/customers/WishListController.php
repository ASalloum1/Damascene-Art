<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreWishListRequest;
use App\Services\customers\WishListService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Throwable;

class WishListController extends Controller
{
    public function __construct(
        private readonly WishListService $wishListService,
    ) {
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

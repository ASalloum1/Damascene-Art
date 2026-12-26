<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreWishListRequest;
use App\Http\Resources\Products\WishListItemResource;
use App\Models\Customer;
use App\Models\WishList;
use App\Services\customers\WishListService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WishListController extends Controller
{
    public function __construct(
        private readonly WishListService $wishListService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            return response()->json([
                'message' => 'Wishlist retrieved successfully.',
                'data' => [
                    'wish_lists' => $this->wishListService->index($customer)
                        ->map(fn (WishList $item): array => WishListItemResource::make($item)->resolve())->all(),
                ],
            ]);
        }, 'Unable to retrieve wishlist right now.', 'Wishlist index failed.');
    }

    public function store(StoreWishListRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $result = $this->wishListService->store(
                $request->user()->customer,
                $request->integer('product_id'),
            );

            return response()->json([
                'message' => $result['created']
                    ? 'Product added to wishlist successfully.'
                    : 'Product is already in wishlist.',
                'data' => [
                    'wish_list' => WishListItemResource::make($result['wish_list'])->resolve(),
                ],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to add product to wishlist right now.', 'Wishlist store failed.', translateModelNotFound: true);
    }

    public function destroy(Request $request, int $wishList): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $wishList): JsonResponse {
            if (! $this->wishListService->destroy($request->user()->customer, $wishList)) {
                return response()->json([
                    'message' => 'Wishlist item not found for your account.',
                ], 404);
            }

            return response()->json([
                'message' => 'Product removed from wishlist successfully.',
            ]);
        }, 'Unable to remove product from wishlist right now.', 'Wishlist delete failed.');
    }
}

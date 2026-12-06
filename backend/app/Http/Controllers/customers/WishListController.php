<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\StoreWishListRequest;
use App\Models\Customer;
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
                    'wish_lists' => $this->wishListService->index($customer),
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
                    'wish_list' => $result['wish_list'],
                ],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to add product to wishlist right now.', 'Wishlist store failed.', translateModelNotFound: true);
    }
}

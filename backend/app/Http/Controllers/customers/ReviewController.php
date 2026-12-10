<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Services\customers\CustomerReviewService;
use App\Support\ReviewRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReviewController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly CustomerReviewService $reviews,
    ) {}

    public function productReviews(Request $request, int $product): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $product): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'rating' => ['nullable', 'integer', 'between:1,5'],
            ]);
            $rating = isset($data['rating']) ? (int) $data['rating'] : null;

            return response()->json([
                'message' => 'Product reviews retrieved successfully.',
                'data' => $this->reviews->productReviews($product, $rating),
            ]);
        }, 'Unable to retrieve product reviews right now.', 'Customers.ReviewController.productReviews', translateHttpExceptions: true);
    }

    public function myProductReview(Request $request, int $product): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Your product review retrieved successfully.',
            'data' => [...$this->reviews->myProductReview($request->user()->customer, $product), 'rules' => ReviewRules::forCustomers()],
        ]), 'Unable to retrieve your review right now.', 'Customers.ReviewController.myProductReview', translateHttpExceptions: true);
    }

    public function submitProductReview(Request $request, int $product): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $product): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'rating' => ['required', 'integer', 'between:1,5'],
                'text' => ['nullable', 'string', 'max:'.ReviewRules::PRODUCT_TEXT_MAX],
            ]);
            $result = $this->reviews->submitProductReview($request->user()->customer, $product, $data);

            return response()->json([
                'message' => $result['created'] ? 'Review submitted for moderation.' : 'Review updated and sent back for moderation.',
                'data' => ['review' => $result['review']],
            ], $result['created'] ? 201 : 200);
        }, 'Unable to save your review right now.', 'Customers.ReviewController.submitProductReview', translateHttpExceptions: true);
    }

    public function pendingStoreFeedback(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Pending store rating retrieved successfully.',
            'data' => [...$this->reviews->pendingStoreFeedback($request->user()->customer), 'rules' => ReviewRules::forCustomers()],
        ]), 'Unable to retrieve the pending store rating right now.', 'Customers.ReviewController.pendingStoreFeedback');
    }

    public function submitStoreFeedback(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'order_id' => ['required', 'integer'],
                'rating' => ['required', 'integer', 'between:1,5'],
                'text' => ['nullable', 'string', 'max:'.ReviewRules::STORE_TEXT_MAX],
            ]);

            return response()->json([
                'message' => 'Store rating submitted for moderation.',
                'data' => ['review' => $this->reviews->submitStoreFeedback($request->user()->customer, $data)],
            ], 201);
        }, 'Unable to save your store rating right now.', 'Customers.ReviewController.submitStoreFeedback');
    }

    public function storeHighlights(): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Store rating highlights retrieved successfully.',
            'data' => ['reviews' => $this->reviews->storeHighlights()],
        ]), 'Unable to retrieve store ratings right now.', 'Customers.ReviewController.storeHighlights');
    }

    public function myReviews(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Your reviews retrieved successfully.',
            'data' => [...$this->reviews->myReviews($request->user()->customer), 'rules' => ReviewRules::forCustomers()],
        ]), 'Unable to retrieve your reviews right now.', 'Customers.ReviewController.myReviews');
    }
}

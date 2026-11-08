<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\GetProductByIdRequest;
use App\Http\Requests\customers\GetProductsByCategoryRequest;
use App\Services\customers\ProductService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class ProductController extends Controller
{
    public function __construct(
        private readonly ProductService $productService,
    ) {
    }

    public function index(): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Products retrieved successfully.',
                'data' => [
                    'products' => $this->productService->allWithCategories(),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Product retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve products right now.',
            ], 500);
        }
    }

    public function show(GetProductByIdRequest $request): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Product retrieved successfully.',
                'data' => [
                    'product' => $this->productService->findProductOrFail($request->validated('product_id')),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Single product retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve product right now.',
            ], 500);
        }
    }

    public function indexByCategory(GetProductsByCategoryRequest $request): JsonResponse
    {
        try {
            $category = $this->productService->findCategoryOrFail($request->validated('category_id'));

            return response()->json([
                'message' => 'Products retrieved successfully.',
                'data' => [
                    'category' => $category,
                    'products' => $this->productService->byCategory($category),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Product retrieval by category failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve products right now.',
            ], 500);
        }
    }
}

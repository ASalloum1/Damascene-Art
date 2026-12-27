<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\GetProductByIdRequest;
use App\Http\Requests\customers\GetProductsByCategoryRequest;
use App\Http\Resources\Categories\CategoryRecordResource;
use App\Http\Resources\Products\ProductRecordResource;
use App\Models\Product;
use App\Services\customers\ProductService;
use Illuminate\Http\JsonResponse;

class ProductController extends Controller
{
    public function __construct(
        private readonly ProductService $productService,
    ) {}

    public function index(): JsonResponse
    {
        return $this->handleRequestFailure(function (): JsonResponse {
            return response()->json([
                'message' => 'Products retrieved successfully.',
                'data' => [
                    'products' => $this->productService->allWithCategories()
                        ->map(fn (Product $product): array => ProductRecordResource::make($product)->resolve())->all(),
                ],
            ]);
        }, 'Unable to retrieve products right now.', 'Product retrieval failed.');
    }

    public function show(GetProductByIdRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Product retrieved successfully.',
                'data' => [
                    'product' => ProductRecordResource::make($this->productService->findProductOrFail($request->validated('product_id')))->resolve(),
                ],
            ]);
        }, 'Unable to retrieve product right now.', 'Single product retrieval failed.', translateModelNotFound: true);
    }

    public function indexByCategory(GetProductsByCategoryRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $category = $this->productService->findCategoryOrFail($request->validated('category_id'));

            return response()->json([
                'message' => 'Products retrieved successfully.',
                'data' => [
                    'category' => CategoryRecordResource::make($category)->resolve(),
                    'products' => $this->productService->byCategory($category)
                        ->map(fn (Product $product): array => ProductRecordResource::make($product)->resolve())->all(),
                ],
            ]);
        }, 'Unable to retrieve products right now.', 'Product retrieval by category failed.');
    }
}

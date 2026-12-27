<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Resources\Categories\CategoryRecordResource;
use App\Models\Category;
use App\Services\customers\CategoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CategoryController extends Controller
{
    public function __construct(
        private readonly CategoryService $categoryService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Categories retrieved successfully.',
                'data' => [
                    'categories' => $this->categoryService->all($request->boolean('sold_out'))
                        ->map(fn (Category $category): array => CategoryRecordResource::make($category)->resolve())->all(),
                ],
            ]);
        }, 'Unable to retrieve categories right now.', 'Category retrieval failed.');
    }
}

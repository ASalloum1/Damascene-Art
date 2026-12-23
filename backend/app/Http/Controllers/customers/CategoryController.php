<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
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
                    'categories' => $this->categoryService->all($request->boolean('sold_out')),
                ],
            ]);
        }, 'Unable to retrieve categories right now.', 'Category retrieval failed.');
    }
}

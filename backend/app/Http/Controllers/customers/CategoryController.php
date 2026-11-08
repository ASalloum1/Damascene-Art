<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Services\customers\CategoryService;
use Illuminate\Http\JsonResponse;

class CategoryController extends Controller
{
    public function __construct(
        private readonly CategoryService $categoryService,
    ) {
    }

    public function index(): JsonResponse
    {
        return $this->handleRequestFailure(function (): JsonResponse {
            return response()->json([
                'message' => 'Categories retrieved successfully.',
                'data' => [
                    'categories' => $this->categoryService->all(),
                ],
            ]);
        }, 'Unable to retrieve categories right now.', 'Category retrieval failed.');
    }
}

<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Services\customers\CategoryService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class CategoryController extends Controller
{
    public function __construct(
        private readonly CategoryService $categoryService,
    ) {
    }

    public function index(): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Categories retrieved successfully.',
                'data' => [
                    'categories' => $this->categoryService->all(),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Category retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve categories right now.',
            ], 500);
        }
    }
}

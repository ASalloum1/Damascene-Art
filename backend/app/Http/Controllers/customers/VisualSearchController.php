<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Services\customers\CustomerVisualSearchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class VisualSearchController extends Controller
{
    public function __construct(private readonly CustomerVisualSearchService $visualSearchService) {}

    public function search(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'file' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        return response()->json($this->visualSearchService->search(
            $validated['file'],
            (int) ($validated['page'] ?? 1),
            (int) ($validated['per_page'] ?? 10),
        ));
    }

    public function logClick(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'query_id' => ['required', 'integer', 'min:1'],
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'result_position' => ['required', 'integer', 'min:1'],
            'similarity_score' => ['required', 'numeric', 'between:-1,1'],
        ]);

        Log::info('Customer clicked a visual-search product result.', [
            'query_id' => $validated['query_id'],
            'product_id' => $validated['product_id'],
            'result_position' => $validated['result_position'],
            'similarity_score' => $validated['similarity_score'],
        ]);

        return response()->json(['logged' => true], 202);
    }
}

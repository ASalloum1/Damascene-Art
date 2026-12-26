<?php

namespace App\Http\Controllers\customers;

use App\Exceptions\VisualSearchUnavailableException;
use App\Http\Controllers\Controller;
use App\Http\Requests\customers\LogVisualSearchClickRequest;
use App\Http\Requests\customers\VisualSearchRequest;
use App\Services\customers\CustomerVisualSearchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;

class VisualSearchController extends Controller
{
    public const FILE_TOO_LARGE_MESSAGE = 'حجم الصورة أكبر من 10 ميجابايت. اختر صورة أصغر.';

    private const UNAVAILABLE_MESSAGE = 'خدمة البحث البصري غير متاحة حالياً. حاول مجدداً بعد قليل.';

    public function __construct(private readonly CustomerVisualSearchService $visualSearchService) {}

    /**
     * Always answers JSON (the browser client sends a multipart form), with
     * a stable `code` the storefront maps to its Arabic or English copy.
     */
    public function search(VisualSearchRequest $request): JsonResponse
    {
        // Paging is clamped rather than validated, so a 422 always means the photo.
        $page = max(1, min(10000, (int) $request->input('page', 1)));
        $perPage = max(1, min(100, (int) $request->input('per_page', 10)));

        try {
            return response()->json($this->visualSearchService->search($request->file('file'), $page, $perPage));
        } catch (VisualSearchUnavailableException) {
            return response()->json([
                'query_id' => null,
                'service_available' => false,
                'code' => 'visual_search_unavailable',
                'message' => self::UNAVAILABLE_MESSAGE,
                'results' => [],
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total_pages' => 1,
                    'total_results' => 0,
                ],
            ], 503);
        }
    }

    public static function fileTooLargeResponse(): JsonResponse
    {
        return response()->json([
            'code' => 'file_too_large',
            'message' => self::FILE_TOO_LARGE_MESSAGE,
        ], 413);
    }

    public function logClick(LogVisualSearchClickRequest $request): JsonResponse
    {
        Log::info('Customer clicked a visual-search product result.', [
            'query_id' => $request->validated('query_id'),
            'product_id' => $request->validated('product_id'),
            'result_position' => $request->validated('result_position'),
            'similarity_score' => $request->validated('similarity_score'),
        ]);

        return response()->json(['logged' => true], 202);
    }
}

<?php

namespace App\Http\Controllers\customers;

use App\Exceptions\VisualSearchUnavailableException;
use App\Http\Controllers\Controller;
use App\Services\customers\CustomerVisualSearchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

class VisualSearchController extends Controller
{
    public const MAX_FILE_KILOBYTES = 10240;

    public const FILE_TOO_LARGE_MESSAGE = 'حجم الصورة أكبر من 10 ميجابايت. اختر صورة أصغر.';

    private const UNSUPPORTED_FILE_MESSAGE = 'نوع الملف غير مدعوم. اختر صورة بصيغة JPEG أو PNG أو WebP.';

    private const UNAVAILABLE_MESSAGE = 'خدمة البحث البصري غير متاحة حالياً. حاول مجدداً بعد قليل.';

    public function __construct(private readonly CustomerVisualSearchService $visualSearchService) {}

    /**
     * Always answers JSON (the browser client sends a multipart form), with
     * a stable `code` the storefront maps to its Arabic or English copy.
     */
    public function search(Request $request): JsonResponse
    {
        $page = max(1, min(10000, (int) $request->input('page', 1)));
        $perPage = max(1, min(100, (int) $request->input('per_page', 10)));
        $file = $request->file('file');

        if ($file instanceof UploadedFile && $this->exceedsSizeLimit($file)) {
            return self::fileTooLargeResponse();
        }

        $validator = Validator::make($request->all(), [
            'file' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        if ($validator->fails()) {
            return response()->json([
                'code' => 'unsupported_file',
                'message' => self::UNSUPPORTED_FILE_MESSAGE,
                'errors' => $validator->errors(),
            ], 422);
        }

        try {
            return response()->json($this->visualSearchService->search($file, $page, $perPage));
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

    private function exceedsSizeLimit(UploadedFile $file): bool
    {
        // PHP rejects files above upload_max_filesize before Laravel sees them.
        if (in_array($file->getError(), [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
            return true;
        }

        return $file->isValid() && $file->getSize() > self::MAX_FILE_KILOBYTES * 1024;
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

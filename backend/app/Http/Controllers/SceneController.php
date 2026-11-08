<?php

namespace App\Http\Controllers;

use App\Http\Requests\customers\StoreCustomerSceneEditRequest;
use App\Models\CustomerSceneEdit;
use App\Services\shared\SceneGenerationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Laravel side of the scene editor (frontend/customer-guest/src/api/sceneEditor.js).
 * Responses use the shapes the frontend reads, not the usual {message, data}
 * envelope: customer-edit returns exactly {id, image_url}, and errors carry
 * {error_code, message}. Model name, token counts and the service URL stay
 * on the server.
 */
class SceneController extends Controller
{
    public const UNAVAILABLE_MESSAGE = 'خدمة توليد المشاهد غير متاحة حالياً. يرجى المحاولة بعد قليل.';

    public const NOT_FOUND_MESSAGE = 'لم يتم العثور على هذا المشهد.';

    public function __construct(
        private readonly SceneGenerationService $sceneService,
    ) {
    }

    public function themes(): JsonResponse
    {
        $themes = $this->sceneService->themes();

        if ($themes === null) {
            return $this->unavailable();
        }

        return response()->json(['themes' => $themes]);
    }

    public function storeCustomerEdit(StoreCustomerSceneEditRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $sceneEdit = $this->sceneService->createCustomerEdit(
            $request->user()->customer,
            $request->file('image'),
            $validated['prompt'],
            $validated['source_type'],
            $validated['source_type'] === 'catalog' ? (int) $validated['source_product_id'] : null,
        );

        if ($sceneEdit === null) {
            return $this->unavailable();
        }

        return response()->json([
            'id' => $sceneEdit->id,
            'image_url' => $this->sceneService->imageUrl($sceneEdit),
        ]);
    }

    /**
     * Idempotent: marking an already-used scene again still answers {ok: true}.
     */
    public function markUsedInOrder(Request $request, int $sceneEdit): JsonResponse
    {
        $scene = CustomerSceneEdit::query()
            ->whereKey($sceneEdit)
            ->where('customer_id', $request->user()->customer->id)
            ->first();

        if ($scene === null) {
            return response()->json([
                'error_code' => 'not_found',
                'message' => self::NOT_FOUND_MESSAGE,
            ], 404);
        }

        if (! $scene->used_in_order) {
            $scene->forceFill([
                'used_in_order' => true,
                'used_in_order_at' => now(),
            ])->save();
        }

        return response()->json(['ok' => true]);
    }

    private function unavailable(): JsonResponse
    {
        return response()->json([
            'error_code' => 'scene.unavailable',
            'message' => self::UNAVAILABLE_MESSAGE,
        ], 503);
    }
}

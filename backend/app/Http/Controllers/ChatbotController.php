<?php

namespace App\Http\Controllers;

use App\Http\Requests\shared\SendChatMessageRequest;
use App\Services\shared\ChatbotService;
use Illuminate\Http\JsonResponse;

/**
 * Public (guest) proxy for the customer chat widget. The responses are the
 * chatbot service's own shapes, not the usual {message, data} envelope,
 * because frontend/customer-guest/src/api/chatbotApi.js reads them as is.
 */
class ChatbotController extends Controller
{
    public const UNAVAILABLE_MESSAGE = 'المساعد الذكي غير متاح حالياً. يرجى المحاولة بعد قليل.';

    /** Body of the 429 from the 'chat' rate limiter (AppServiceProvider). */
    public const RATE_LIMITED_MESSAGE = 'وصلت إلى الحد المسموح من الرسائل خلال دقيقة. يرجى الانتظار قليلاً ثم المحاولة مجدداً.';

    public function __construct(
        private readonly ChatbotService $chatbotService,
    ) {}

    public function send(SendChatMessageRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $result = $this->chatbotService->chat(
            $validated['message'],
            $validated['session_id'],
            $validated['conversation_history'] ?? [],
        );

        if ($result === null) {
            return $this->unavailable();
        }

        return response()->json($result);
    }

    public function health(): JsonResponse
    {
        $result = $this->chatbotService->health();

        if ($result === null) {
            return $this->unavailable();
        }

        return response()->json($result);
    }

    private function unavailable(): JsonResponse
    {
        return response()->json([
            'message' => self::UNAVAILABLE_MESSAGE,
        ], 503);
    }
}

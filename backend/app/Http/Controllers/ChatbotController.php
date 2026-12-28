<?php

namespace App\Http\Controllers;

use App\Http\Requests\shared\SendChatMessageRequest;
use App\Http\Resources\Products\AssistantProductResource;
use App\Services\assistant\Assistant;
use App\Services\shared\ChatbotService;
use Illuminate\Http\JsonResponse;

/**
 * Public (guest) proxy for the customer chat widget. The responses have
 * shapes of their own, not the usual {message, data} envelope,
 * because frontend/customer-guest/src/assistant/chat.ts reads them as is.
 */
class ChatbotController extends Controller
{
    public const UNAVAILABLE_MESSAGE = 'المساعد الذكي غير متاح حالياً. يرجى المحاولة بعد قليل.';

    /** Body of the 429 from the 'chat' rate limiter (AppServiceProvider). */
    public const RATE_LIMITED_MESSAGE = 'وصلت إلى الحد المسموح من الرسائل خلال دقيقة. يرجى الانتظار قليلاً ثم المحاولة مجدداً.';

    public function __construct(
        private readonly Assistant $assistant,
        private readonly ChatbotService $chatbotService,
    ) {}

    public function send(SendChatMessageRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $answer = $this->assistant->answer($validated['message'], $validated['session_id'], $validated['conversation_history'] ?? []);

        if ($answer === null) {
            return $this->unavailable();
        }

        return response()->json([
            'response' => $answer->text,
            // The answer to another part of the question, under the products.
            'also' => $answer->also,
            // The one that the browser made, so it keeps it.
            'session_id' => (string) $validated['session_id'],
            'products' => AssistantProductResource::collection($answer->products),
            // It ends in a question. The browser sends it back, so that the next answer does not ask again.
            'asked' => $answer->asked,
        ]);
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

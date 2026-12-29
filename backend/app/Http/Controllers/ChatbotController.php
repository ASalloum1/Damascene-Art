<?php

namespace App\Http\Controllers;

use App\Http\Requests\shared\SendChatMessageRequest;
use App\Http\Resources\Messages\AssistantMessageResource;
use App\Http\Resources\Orders\AssistantOrderResource;
use App\Http\Resources\Products\AssistantProductResource;
use App\Http\Resources\Products\ShopProductResource;
use App\Models\Customer;
use App\Services\assistant\Assistant;
use App\Services\assistant\AssistantUnavailable;
use App\Services\shared\ChatbotService;
use Illuminate\Http\JsonResponse;

/**
 * Proxy for the customer chat widget, for guests and for signed-in customers. The responses have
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
        return $this->answer($request, null);
    }

    /** The same for a signed-in customer, who can ask about their own orders too. */
    public function sendAsCustomer(SendChatMessageRequest $request): JsonResponse
    {
        return $this->answer($request, $request->user()->customer);
    }

    private function answer(SendChatMessageRequest $request, ?Customer $customer): JsonResponse
    {
        $validated = $request->validated();

        try {
            $answer = $this->assistant->answer($validated['message'], $validated['session_id'], $validated['conversation_history'] ?? [], $customer, $validated['page_product'] ?? null);
        } catch (AssistantUnavailable) {
            return $this->unavailable('assistant_unavailable');
        }

        if ($answer === null) {
            return $this->unavailable('assistant_retry');
        }

        return response()->json([
            /** @var string */
            'response' => $answer->text,
            // The answer to another part of the question, under the products.
            'also' => $answer->also,
            // The one that the browser made, so it keeps it.
            'session_id' => (string) $validated['session_id'],
            'products' => AssistantProductResource::collection($answer->products),
            // The customer's own orders that it is about. Empty when it is about orders and has none to show, null when it is about something else.
            'orders' => $answer->orders === null ? null : AssistantOrderResource::collection($answer->orders),
            // It needs the customer to sign in first.
            'sign_in' => $answer->signIn,
            // It ends in a question. The browser sends it back, so that the next answer does not ask again.
            'asked' => $answer->asked,
            // It did not help. Sent back too: after the second one in a row, a person is offered.
            'weak' => $answer->weak,
            // A message to the team that is ready to be sent, for the customer to read first.
            'person' => $answer->person === null ? null : AssistantMessageResource::make($answer->person),
            // A picture that the customer can have made with a press. Nothing is made before it.
            'picture' => $answer->picture === null ? null : [
                /** @var 'writing'|'change'|'room' */
                'kind' => $answer->picture->kind,
                // Without one, the customer chooses it among `products`.
                'product' => $answer->picture->product === null ? null : ShopProductResource::make($answer->picture->product),
                'text' => $answer->picture->text,
                /** @var 'naskh'|'ruqaa'|'kufi'|null */
                'hand' => $answer->picture->hand,
                /** @var 'shell'|'laser'|null */
                'craft' => $answer->picture->craft,
                'wish' => $answer->picture->wish,
                // Nothing is left to ask: the button is enough.
                'ready' => $answer->picture->ready,
            ],
        ]);
    }

    public function health(): JsonResponse
    {
        $result = $this->chatbotService->health();

        if ($result === null) {
            return response()->json(['message' => self::UNAVAILABLE_MESSAGE], 503);
        }

        return response()->json($result);
    }

    private function unavailable(string $code): JsonResponse
    {
        return response()->json([
            'message' => self::UNAVAILABLE_MESSAGE,
            'error_code' => $code,
        ], 503);
    }
}

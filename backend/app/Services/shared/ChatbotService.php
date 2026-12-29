<?php

namespace App\Services\shared;

use App\Services\assistant\AssistantUnavailable;
use App\Services\assistant\Question;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Proxy to the damascene-chatbot RAG service (ai-services/damascene-chatbot).
 *
 * See ai-services/damascene-chatbot/INTEGRATION.md. The service is stateless:
 * the caller sends the recent conversation with every message. A temporary
 * failure returns null. A refusal throws AssistantUnavailable so a failed
 * agent step can give the same notice as a failed first call (ADR 0025).
 */
class ChatbotService
{
    /** Matches the service's ChatRequest limit on conversation_history. */
    public const HISTORY_LIMIT = 20;

    /** Seconds for one call. Nobody is asked twice: a second try would come after the customer has left. */
    private const LONGEST_ANSWER = 10.0;

    private const LONGEST_STEP = 8.0;

    /** Codes of a refusal that comes again: no credit, a refused key, no key. */
    public const UNAVAILABLE = ['llm_not_configured', 'provider_auth', 'provider_rate_limited', 'provider_error'];

    private const TEMPORARY = ['provider_unavailable', 'provider_timeout', 'provider_empty', 'retrieval_unavailable', 'tool_call_unusable'];

    /**
     * Asks the conversation agent, which may hand the question over to one of $agents (#199).
     *
     * @param  list<string>  $agents
     * @return array{response: string, language: string, handover: array{agent: string, also: string, details: array<string, string>}|null, store_amounts: list<float>}|null
     */
    public function chat(Question $question, array $agents): ?array
    {
        $names = array_column($question->shownBefore, 'name', 'id');
        $answer = $this->ask('/chat', $question, [
            'conversation_history' => array_map(fn (array $turn): array => $this->turnWithNames($turn, $names), $question->history),
            'agents' => $agents,
            'page_product' => $question->page?->name,
        ], self::LONGEST_ANSWER);

        if ($answer === null) {
            return null;
        }

        $agent = $answer['handover']['agent'] ?? null;
        $handedOver = is_string($agent) && in_array($agent, $agents, true);

        if (! $handedOver && (! is_string($answer['response'] ?? null) || $answer['response'] === '')) {
            Log::error('ChatbotService::chat got a response without an answer.', ['session' => $this->upstreamSessionId($question->sessionId)]);

            return null;
        }

        return [
            'response' => (string) ($answer['response'] ?? ''),
            'language' => ($answer['language'] ?? null) === 'en' ? 'en' : 'ar',
            'handover' => $handedOver ? [
                'agent' => $agent,
                'also' => is_string($answer['handover']['also'] ?? null) ? $answer['handover']['also'] : '',
                'details' => array_filter((array) ($answer['handover']['details'] ?? []), is_string(...)),
            ] : null,
            'store_amounts' => array_map(floatval(...), array_values(array_filter((array) ($answer['store_amounts'] ?? []), is_numeric(...)))),
        ];
    }

    /**
     * One step of an agent: which of its tools its model uses next, and with what.
     *
     * @param  array<string, mixed>  $data  what the agent may know
     * @return array{tool: string, arguments: array<string, mixed>}|null
     */
    public function step(string $agent, Question $question, string $language, array $data, bool $mustFinish): ?array
    {
        $step = $this->ask("/agents/$agent", $question, [
            // The agent that reads the text of products hears nothing of the customer's orders. The orders agent brings its own history.
            'conversation_history' => self::productHistory($question),
            'language' => $language,
            'must_finish' => $mustFinish,
            ...$data,
        ], self::LONGEST_STEP);

        if ($step === null || (is_string($step['tool'] ?? null) && is_array($step['arguments'] ?? null))) {
            return $step === null ? null : Arr::only($step, ['tool', 'arguments']);
        }
        Log::error('ChatbotService::step got a step without a tool.', ['agent' => $agent, 'session' => $this->upstreamSessionId($question->sessionId)]);

        return null;
    }

    private static function productHistory(Question $question): array
    {
        $known = array_column($question->shownBefore, 'id', 'id');
        $history = $question->history;
        foreach ($history as $at => $turn) {
            if (isset($turn['products'])) {
                $history[$at]['products'] = Question::inDisplayOrder($turn['products'], $known);
            }
        }

        return array_map(fn (array $turn): array => [
            ...Arr::only($turn, ['role', 'content', 'products']),
            ...(isset($turn['picture']['product']) ? ['products' => Question::inDisplayOrder(Question::meantIn($turn), $known)] : []),
        ], self::withoutOrders($history));
    }

    /**
     * Once orders came up, only the answers that showed products or asked back go along, each with its question: they come
     * from agents that hear nothing of an order. The conversation agent can repeat what it read, and nothing marks that.
     *
     * @param  list<array<string, mixed>>  $history
     * @return list<array<string, mixed>>
     */
    private static function withoutOrders(array $history): array
    {
        if (array_all($history, fn (array $turn): bool => ! isset($turn['orders']))) {
            return $history;
        }
        $isOfProducts = fn (int $at): bool => ($history[$at]['products'] ?? []) !== [] || ($history[$at]['asked'] ?? false);

        return array_values(array_filter($history, fn (array $turn, int $at): bool => $isOfProducts($turn['role'] === 'user' ? $at + 1 : $at), ARRAY_FILTER_USE_BOTH));
    }

    /**
     * What the conversation agent hears of the products under an answer: which ones, and never a price to repeat. Of a
     * card for a picture it hears the product, and the words that the customer wants on it.
     *
     * @param  array<string, mixed>  $turn
     * @param  array<int, string>  $names  by the id of the product
     * @return array{role: string, content: string, products_shown?: list<string>, picture_shown?: array<string, string>}
     */
    private function turnWithNames(array $turn, array $names): array
    {
        $shown = Question::inDisplayOrder($turn['products'] ?? [], $names);

        $onCard = $names[$turn['picture']['product'] ?? 0] ?? null;

        return [
            ...Arr::only($turn, ['role', 'content']),
            ...($shown === [] ? [] : ['products_shown' => $shown]),
            ...($onCard === null ? [] : ['picture_shown' => ['product' => $onCard, 'kind' => $turn['picture']['kind'], 'text' => $turn['picture']['text'] ?? '']]),
        ];
    }

    /**
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>|null
     */
    private function ask(string $path, Question $question, array $body, float $longest): ?array
    {
        $seconds = min($longest, $question->secondsLeft());
        $request = $seconds < 1 ? null : $this->request($seconds);

        if ($request === null) {
            return null;
        }

        $upstreamSessionId = $this->upstreamSessionId($question->sessionId);

        try {
            $response = $request->post($path, [
                'message' => $question->message,
                'session_id' => $upstreamSessionId,
                ...$body,
            ]);
        } catch (ConnectionException $exception) {
            Log::warning('ChatbotService::ask could not reach the chatbot service.', [
                'path' => $path,
                'session' => $upstreamSessionId,
                'exception' => $exception::class,
            ]);

            return null;
        }

        if ($response->failed()) {
            // Only known codes are safe to log. A status alone cannot tell a refusal from an empty answer.
            $code = $response->json('detail.code');
            Log::error('ChatbotService::ask got an error from the chatbot service.', [
                'path' => $path,
                'session' => $upstreamSessionId,
                'status' => $response->status(),
                'code' => in_array($code, [...self::UNAVAILABLE, ...self::TEMPORARY], true) ? $code : null,
            ]);
            if (in_array($code, self::UNAVAILABLE, true)) {
                throw new AssistantUnavailable;
            }

            return null;
        }

        return is_array($response->json()) ? $response->json() : [];
    }

    /**
     * @return array{status: string, kb_size: int, model: string}|null
     */
    public function health(): ?array
    {
        $request = $this->request((float) config('services.chatbot.health_timeout', 5));

        if ($request === null) {
            return null;
        }

        try {
            $response = $request->get('/health');
        } catch (ConnectionException $exception) {
            Log::warning('ChatbotService::health could not reach the chatbot service.', [
                'exception' => $exception::class,
            ]);

            return null;
        }

        // Ready only with an ingested knowledge base: an empty index makes
        // every answer vague (#93 section 2, case 6).
        $kbSize = (int) $response->json('kb_size', 0);

        if ($response->failed() || $response->json('status') !== 'ok' || $kbSize <= 0) {
            Log::warning('ChatbotService::health reported the chatbot service unhealthy.', [
                'status' => $response->status(),
                'kb_size' => $kbSize,
            ]);

            return null;
        }

        return [
            'status' => 'ok',
            'kb_size' => $kbSize,
            'model' => (string) $response->json('model', ''),
        ];
    }

    private function request(float $timeout): ?PendingRequest
    {
        $url = rtrim((string) config('services.chatbot.url'), '/');

        if ($url === '') {
            Log::warning('ChatbotService::request has no chatbot URL configured (CHATBOT_URL).');

            return null;
        }

        $request = Http::baseUrl($url)
            ->acceptJson()
            ->asJson()
            ->connectTimeout(min(5, $timeout))
            ->timeout($timeout);

        $apiKey = (string) config('services.chatbot.api_key');

        if ($apiKey !== '') {
            $request = $request->withHeaders(['X-API-Key' => $apiKey]);
        }

        return $request;
    }

    /**
     * INTEGRATION.md section 10: never forward a client-supplied value as the
     * session id. Derive a stable, server-side id from it instead.
     */
    private function upstreamSessionId(string $sessionId): string
    {
        return 'web-'.substr(hash_hmac('sha256', $sessionId, (string) config('app.key')), 0, 32);
    }
}

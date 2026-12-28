<?php

namespace App\Services\shared;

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
 * the caller sends the recent conversation with every message. Every failure
 * (not configured, timeout, connection refused, non-2xx, malformed body)
 * returns null so the controller can answer 503 without exposing the service
 * URL, the API key or the upstream error body.
 */
class ChatbotService
{
    /** Matches the service's ChatRequest limit on conversation_history. */
    public const HISTORY_LIMIT = 20;

    /**
     * Asks the conversation agent, which may hand the question over to one of $agents (#199).
     *
     * @param  list<string>  $agents
     * @return array{response: string, language: string, handover: array{agent: string, rest: string}|null, store_amounts: list<float>}|null
     */
    public function chat(Question $question, array $agents): ?array
    {
        $answer = $this->ask('/chat', $question, [
            'conversation_history' => array_map(fn (array $turn): array => Arr::only($turn, ['role', 'content']), $question->history),
            'agents' => $agents,
        ], $question->secondsLeft());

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
            'handover' => $handedOver ? ['agent' => $agent, 'rest' => is_string($answer['handover']['rest'] ?? null) ? $answer['handover']['rest'] : ''] : null,
            'store_amounts' => array_map(floatval(...), array_values(array_filter((array) ($answer['store_amounts'] ?? []), is_numeric(...)))),
        ];
    }

    /**
     * One step of a specialist: which of its tools its model uses next, and with what.
     *
     * @param  array<string, mixed>  $data  what the specialist may know
     * @return array{tool: string, arguments: array<string, mixed>}|null
     */
    public function step(string $agent, Question $question, string $language, array $data, bool $mustFinish, float $seconds): ?array
    {
        $step = $this->ask("/agents/$agent", $question, [
            'conversation_history' => $question->history,
            'language' => $language,
            'must_finish' => $mustFinish,
            ...$data,
        ], $seconds);

        return is_string($step['tool'] ?? null) && is_array($step['arguments'] ?? null) ? Arr::only($step, ['tool', 'arguments']) : null;
    }

    /**
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>|null
     */
    private function ask(string $path, Question $question, array $body, float $seconds): ?array
    {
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
            // Status and the service's error code only: the rest of the
            // upstream body can echo the customer's message. Every failure,
            // the provider's own 429 included, reaches the customer as 503;
            // the customer's 429 is this app's 'chat' rate limiter.
            $code = $response->json('detail.code');
            Log::error('ChatbotService::ask got an error from the chatbot service.', [
                'path' => $path,
                'session' => $upstreamSessionId,
                'status' => $response->status(),
                'code' => is_string($code) ? $code : null,
            ]);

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

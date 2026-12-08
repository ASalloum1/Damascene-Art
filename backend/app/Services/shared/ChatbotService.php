<?php

namespace App\Services\shared;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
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
     * @param  array<int, array{role: string, content: string}>  $history
     * @return array{response: string, session_id: string}|null
     */
    public function chat(string $message, string $sessionId, array $history = []): ?array
    {
        $request = $this->request((int) config('services.chatbot.timeout', 55));

        if ($request === null) {
            return null;
        }

        $upstreamSessionId = $this->upstreamSessionId($sessionId);

        try {
            $response = $request->post('/chat', [
                'message' => $message,
                'session_id' => $upstreamSessionId,
                'conversation_history' => $this->normalizeHistory($history),
            ]);
        } catch (ConnectionException $exception) {
            Log::warning('ChatbotService::chat could not reach the chatbot service.', [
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
            Log::error('ChatbotService::chat got an error from the chatbot service.', [
                'session' => $upstreamSessionId,
                'status' => $response->status(),
                'code' => is_string($code) ? $code : null,
            ]);

            return null;
        }

        $answer = $response->json('response');

        if (! is_string($answer) || $answer === '') {
            Log::error('ChatbotService::chat got a response without an answer.', [
                'session' => $upstreamSessionId,
                'status' => $response->status(),
            ]);

            return null;
        }

        // Echo the caller's session id, not the derived one, so the widget
        // keeps the id it minted.
        return [
            'response' => $answer,
            'session_id' => $sessionId,
        ];
    }

    /**
     * @return array{status: string, kb_size: int, model: string}|null
     */
    public function health(): ?array
    {
        $request = $this->request((int) config('services.chatbot.health_timeout', 5));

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

    private function request(int $timeout): ?PendingRequest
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

    /**
     * Keep only well-formed user/assistant turns, newest last, capped at the
     * service's limit.
     *
     * @param  array<int, mixed>  $history
     * @return array<int, array{role: string, content: string}>
     */
    private function normalizeHistory(array $history): array
    {
        $turns = [];

        foreach ($history as $item) {
            if (! is_array($item)) {
                continue;
            }

            $role = $item['role'] ?? null;
            $content = $item['content'] ?? null;

            if (! in_array($role, ['user', 'assistant'], true) || ! is_string($content) || $content === '') {
                continue;
            }

            $turns[] = ['role' => $role, 'content' => $content];
        }

        return array_slice($turns, -self::HISTORY_LIMIT);
    }
}

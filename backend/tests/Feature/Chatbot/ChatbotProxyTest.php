<?php

namespace Tests\Feature\Chatbot;

use App\Http\Controllers\ChatbotController;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ChatbotProxyTest extends TestCase
{
    private const SERVICE_URL = 'http://chatbot.internal:18001';

    private const API_KEY = 'test-shared-secret';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.chatbot.url' => self::SERVICE_URL,
            'services.chatbot.api_key' => self::API_KEY,
        ]);

        Http::preventStrayRequests();
    }

    public function test_answer_from_the_service_is_passed_through(): void
    {
        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response([
                'response' => 'نعم، نشحن إلى جميع أنحاء العالم.',
                'session_id' => 'web-upstream',
            ]),
        ]);

        $this->postJson('/api/chat', [
            'message' => 'هل تشحنون للخارج؟',
            'session_id' => 'browser-session-1',
            'conversation_history' => [],
        ])
            ->assertOk()
            ->assertExactJson([
                'response' => 'نعم، نشحن إلى جميع أنحاء العالم.',
                'also' => '',
                'session_id' => 'browser-session-1',
                'products' => [],
                'orders' => null,
                'sign_in' => false,
                'asked' => false,
                'weak' => false,
                'person' => null,
                'picture' => null,
            ]);

        Http::assertSent(function (Request $request): bool {
            return $request->url() === self::SERVICE_URL.'/chat'
                && $request->method() === 'POST'
                && $request->hasHeader('X-API-Key', self::API_KEY)
                && $request['message'] === 'هل تشحنون للخارج؟'
                && is_string($request['session_id'])
                && $request['session_id'] !== 'browser-session-1'
                && str_starts_with($request['session_id'], 'web-');
        });
    }

    public function test_conversation_history_is_forwarded(): void
    {
        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response(['response' => 'أهلاً', 'session_id' => 'x']),
        ]);

        $history = [
            ['role' => 'user', 'content' => 'مرحبا'],
            ['role' => 'assistant', 'content' => 'أهلاً بكم في Damascene Art'],
        ];

        $this->postJson('/api/chat', [
            'message' => 'ما هي طرق الدفع؟',
            'session_id' => 'browser-session-2',
            'conversation_history' => $history,
        ])->assertOk();

        Http::assertSent(fn (Request $request): bool => $request['conversation_history'] === $history);
    }

    public function test_api_key_header_is_omitted_when_not_configured(): void
    {
        config(['services.chatbot.api_key' => '']);

        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response(['response' => 'أهلاً', 'session_id' => 'x']),
        ]);

        $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])->assertOk();

        Http::assertSent(fn (Request $request): bool => ! $request->hasHeader('X-API-Key')
            && $request['conversation_history'] === []);
    }

    public function test_service_down_returns_503_without_leaking_url_or_key(): void
    {
        Http::fake(function (): never {
            throw new ConnectionException('cURL error 7: Failed to connect to chatbot.internal port 18001');
        });

        $response = $this->postJson('/api/chat', [
            'message' => 'مرحبا',
            'session_id' => 'browser-session-3',
        ]);

        $response
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE, 'error_code' => 'assistant_retry']);

        $this->assertStringNotContainsString('chatbot.internal', $response->getContent());
        $this->assertStringNotContainsString(self::API_KEY, $response->getContent());
    }

    public function test_service_error_returns_503_without_upstream_body(): void
    {
        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response(['detail' => 'Invalid or missing API key'], 401),
        ]);

        $response = $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's']);

        $response
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE, 'error_code' => 'assistant_retry']);
    }

    /**
     * @return array<string, array{int, string, string}>
     */
    public static function upstreamFailures(): array
    {
        return [
            'missing provider key' => [503, 'llm_not_configured', 'assistant_unavailable'],
            'provider rejected the key' => [502, 'provider_auth', 'assistant_unavailable'],
            'provider quota' => [429, 'provider_rate_limited', 'assistant_unavailable'],
            'provider refused' => [502, 'provider_error', 'assistant_unavailable'],
            'provider down' => [503, 'provider_unavailable', 'assistant_retry'],
            'provider timeout' => [504, 'provider_timeout', 'assistant_retry'],
            'empty response' => [502, 'provider_empty', 'assistant_retry'],
            'bad tool' => [502, 'tool_call_unusable', 'assistant_retry'],
            'retrieval' => [503, 'retrieval_unavailable', 'assistant_retry'],
            'unrecognized code on 429' => [429, 'raw provider text sk-leak', 'assistant_retry'],
        ];
    }

    #[DataProvider('upstreamFailures')]
    public function test_provider_failures_reach_the_customer_as_503_without_details(int $status, string $code, string $expected): void
    {
        Log::spy();
        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response([
                'detail' => ['code' => $code, 'message' => 'raw provider text https://llm.provider.invalid key=sk-leak'],
            ], $status),
        ]);

        $response = $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's']);

        $response
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE, 'error_code' => $expected]);
        Log::shouldHaveReceived('error')->once()->withArgs(function (string $message, array $context) use ($status, $code): bool {
            $this->assertSame($status, $context['status']);
            $this->assertSame(str_contains($code, 'sk-leak') ? null : $code, $context['code']);
            $this->assertDoesNotMatchRegularExpression('/sk-leak|raw provider text|llm\.provider|test-shared-secret/', $message.json_encode($context));

            return true;
        });
    }

    public function test_missing_service_url_returns_503_without_calling_out(): void
    {
        config(['services.chatbot.url' => '']);
        Http::fake();

        $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])
            ->assertStatus(503);

        Http::assertNothingSent();
    }

    public function test_empty_message_is_rejected(): void
    {
        Http::fake();

        $this->postJson('/api/chat', [
            'message' => '   ',
            'session_id' => 'browser-session-4',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['message']);

        Http::assertNothingSent();
    }

    public function test_message_over_500_characters_and_bad_history_are_rejected(): void
    {
        Http::fake();

        $this->postJson('/api/chat', [
            'message' => str_repeat('ب', 501),
            'session_id' => 's',
            'conversation_history' => [['role' => 'system', 'content' => 'x']],
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['message', 'conversation_history.0.role']);

        Http::assertNothingSent();
    }

    public function test_chat_is_rate_limited(): void
    {
        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response(['response' => 'أهلاً', 'session_id' => 'x']),
        ]);

        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])->assertOk();
        }

        $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])
            ->assertStatus(429)
            ->assertHeader('Retry-After')
            ->assertExactJson([
                'error_code' => 'rate_limited',
                'message' => ChatbotController::RATE_LIMITED_MESSAGE,
            ]);

        Http::assertSentCount(10);
    }

    public function test_service_failures_count_toward_the_chat_limit(): void
    {
        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response(['detail' => ['code' => 'provider_unavailable']], 503),
        ]);

        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])->assertStatus(503);
        }

        $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])->assertStatus(429);
    }

    public function test_chat_limit_is_configurable(): void
    {
        config(['services.chatbot.per_minute' => 2]);
        Http::fake([
            self::SERVICE_URL.'/chat' => Http::response(['response' => 'أهلاً', 'session_id' => 'x']),
        ]);

        $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])->assertOk();
        $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])->assertOk();
        $this->postJson('/api/chat', ['message' => 'مرحبا', 'session_id' => 's'])->assertStatus(429);
    }

    public function test_health_passes_through_service_status(): void
    {
        Http::fake([
            self::SERVICE_URL.'/health' => Http::response([
                'status' => 'ok',
                'kb_size' => 2035,
                'model' => 'gemini-2.5-flash',
            ]),
        ]);

        $this->getJson('/api/chat/health')
            ->assertOk()
            ->assertExactJson([
                'status' => 'ok',
                'kb_size' => 2035,
                'model' => 'gemini-2.5-flash',
            ]);
    }

    public function test_health_returns_503_when_the_knowledge_base_is_empty(): void
    {
        Http::fake([
            self::SERVICE_URL.'/health' => Http::response([
                'status' => 'ok',
                'kb_size' => 0,
                'model' => 'gemini-2.5-flash',
            ]),
        ]);

        $this->getJson('/api/chat/health')
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE]);
    }

    public function test_health_returns_503_when_the_service_reports_degraded(): void
    {
        Http::fake([
            self::SERVICE_URL.'/health' => Http::response([
                'status' => 'degraded',
                'kb_size' => 0,
                'model' => 'gemini-2.5-flash',
            ], 503),
        ]);

        $this->getJson('/api/chat/health')
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE]);
    }

    public function test_health_returns_503_when_service_is_down(): void
    {
        Http::fake(function (): never {
            throw new ConnectionException('Connection refused');
        });

        $this->getJson('/api/chat/health')
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE]);
    }
}

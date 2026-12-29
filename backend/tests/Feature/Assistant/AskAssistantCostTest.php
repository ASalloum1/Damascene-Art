<?php

namespace Tests\Feature\Assistant;

use App\Console\AssistantCost;
use App\Services\shared\ChatbotService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class AskAssistantCostTest extends TestCase
{
    private const SERVICE = 'https://chatbot.test';

    private const USAGE = ['requested' => 'gemini-helium', 'served' => 'gemini-helium', 'input' => 10000, 'output' => 1000, 'cached' => 4000];

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.chatbot.url' => self::SERVICE, 'services.chatbot.api_key' => 'test']);
        Http::preventStrayRequests();
    }

    private function watch(string $model = 'gemini-helium'): AssistantCost
    {
        Http::fake([self::SERVICE.'/health' => Http::response(['status' => 'ok', 'kb_size' => 1, 'model' => $model])]);

        return AssistantCost::watch(app(ChatbotService::class));
    }

    public function test_the_price_counts_every_step_and_the_ceiling_assumes_no_cache_hits(): void
    {
        $cost = $this->watch();
        Http::fake([
            self::SERVICE.'/chat' => Http::response([], 200, ['X-Assistant-Usage' => json_encode(self::USAGE)]),
            self::SERVICE.'/agents/orders' => Http::response([], 200, ['X-Assistant-Usage' => json_encode([...self::USAGE, 'cached' => 0])]),
        ]);

        Http::post(self::SERVICE.'/chat');
        Http::post(self::SERVICE.'/agents/orders');

        $this->assertEqualsWithDelta(0.0393, $cost->price(), 1e-10);
        $this->assertEqualsWithDelta(0.045, $cost->ceiling(), 1e-10);
    }

    public function test_another_configured_model_stops_before_the_first_question(): void
    {
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('model');
        $this->watch('another-model');
    }

    public static function unpriced(): iterable
    {
        yield 'served another model' => [[...self::USAGE, 'served' => 'another-model']];
        yield 'requested another model' => [[...self::USAGE, 'requested' => 'another-model']];
        yield 'unknown model' => [[...self::USAGE, 'served' => null]];
        yield 'no counts' => [null];
        yield 'negative output' => [[...self::USAGE, 'output' => -1]];
        yield 'more cached than sent' => [[...self::USAGE, 'cached' => 10001]];
    }

    #[DataProvider('unpriced')]
    public function test_an_unpriced_answer_stops_even_the_next_step(?array $usage): void
    {
        $cost = $this->watch();
        Http::fake([self::SERVICE.'/*' => Http::response([], 200, $usage ? ['X-Assistant-Usage' => json_encode($usage)] : [])]);

        Http::post(self::SERVICE.'/chat');

        try {
            Http::post(self::SERVICE.'/agents/products');
            $this->fail('A second call was sent.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('usage', $exception->getMessage());
        }
        Http::assertSentCount(1);
        $this->expectException(RuntimeException::class);
        $cost->price();
    }

    public function test_a_lost_response_cannot_count_as_a_free_call(): void
    {
        $cost = $this->watch();
        Http::fake([self::SERVICE.'/chat' => Http::failedConnection()]);

        try {
            Http::post(self::SERVICE.'/chat');
            $this->fail('Expected a lost response.');
        } catch (ConnectionException) {
            $this->expectException(RuntimeException::class);
            $cost->ceiling();
        }
    }
}

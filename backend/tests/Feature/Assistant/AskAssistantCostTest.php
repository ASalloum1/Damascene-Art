<?php

namespace Tests\Feature\Assistant;

use App\Console\AssistantCost;
use App\Services\shared\ChatbotService;
use Illuminate\Console\Command;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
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

    private function watch(string $model = 'gemini-helium', float $cap = 1.0): AssistantCost
    {
        Http::fake([self::SERVICE.'/health' => Http::response(['status' => 'ok', 'kb_size' => 1, 'model' => $model])]);

        return AssistantCost::watch(app(ChatbotService::class), $cap);
    }

    /** @param  array<string, mixed>  ...$usages  of the answers, in order */
    private function answers(array ...$usages): void
    {
        $answers = Http::sequence();
        foreach ($usages as $usage) {
            $answers->push([], 200, ['X-Assistant-Usage' => json_encode($usage)]);
        }
        Http::fake([self::SERVICE.'/*' => $answers]);
    }

    private function assertNoFurtherCall(string $why): void
    {
        $sent = count(Http::recorded());
        try {
            Http::post(self::SERVICE.'/agents/products');
            $this->fail('Another call was sent.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString($why, $exception->getMessage());
        }
        Http::assertSentCount($sent);
    }

    public function test_the_price_counts_every_step_and_the_ceiling_assumes_no_cache_hits(): void
    {
        $cost = $this->watch();
        $this->answers(self::USAGE, [...self::USAGE, 'cached' => 0]);

        Http::post(self::SERVICE.'/chat');
        Http::post(self::SERVICE.'/agents/orders');

        $all = $cost->since();
        $this->assertEqualsWithDelta(0.0393, $all['price'], 1e-10);
        $this->assertEqualsWithDelta(0.045, $all['ceiling'], 1e-10);
        $this->assertSame([2, 0, 20000, 4000, 2000], [$all['calls'], $all['lost'], $all['input'], $all['cached'], $all['output']]);
        // The second question alone.
        $this->assertEqualsWithDelta(0.0225, $cost->since(1)['price'], 1e-10);
        $this->assertNull($cost->stopped());
    }

    public function test_a_call_that_may_not_fit_into_the_amount_is_not_sent(): void
    {
        // 0.0225 are spent, 0.05 stay free for the next call.
        $cost = $this->watch(cap: 0.0724);
        $this->answers(self::USAGE, self::USAGE);

        Http::post(self::SERVICE.'/chat');

        $this->assertNoFurtherCall('may not fit into $0.07');
        $this->assertSame(1, $cost->since()['calls']);
        $this->assertNotNull($cost->stopped());
    }

    public function test_the_dearest_call_so_far_is_kept_free_for_the_next_one(): void
    {
        // One call for 0.09: the next one may cost as much, so 0.18 are needed.
        $dear = ['input' => 10000, 'output' => 10000, 'cached' => 0];
        $this->watch(cap: 0.179);
        $this->answers([...self::USAGE, ...$dear], self::USAGE);

        Http::post(self::SERVICE.'/chat');

        $this->assertNoFurtherCall('may not fit');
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

        $this->assertNoFurtherCall('usage');
        $this->assertSame(AssistantCost::RESERVE, $cost->ceiling());
    }

    public function test_a_lost_answer_counts_as_a_dear_call_and_the_questions_go_on(): void
    {
        $cost = $this->watch();
        Http::fake([
            self::SERVICE.'/chat' => Http::failedConnection(),
            self::SERVICE.'/agents/orders' => Http::response(['detail' => ['code' => 'provider_timeout']], 504),
        ]);

        try {
            Http::post(self::SERVICE.'/chat');
            $this->fail('Expected a lost answer.');
        } catch (ConnectionException) {
            Http::post(self::SERVICE.'/agents/orders');
        }

        $this->assertSame(2 * AssistantCost::RESERVE, $cost->ceiling());
        $this->assertSame(2, $cost->since()['lost']);
        $this->assertNull($cost->stopped());
    }

    public function test_a_refusal_of_the_provider_ends_the_run(): void
    {
        $cost = $this->watch();
        Http::fake([self::SERVICE.'/*' => Http::response(['detail' => ['code' => 'provider_rate_limited']], 429)]);

        Http::post(self::SERVICE.'/chat');

        $this->assertStringContainsString('provider_rate_limited', (string) $cost->stopped());
        $this->assertNoFurtherCall('provider_rate_limited');
    }

    #[TestWith(['0'])]
    #[TestWith(['-1'])]
    #[TestWith(['one'])]
    #[TestWith(['1e999'])]
    #[TestWith([''])]
    public function test_the_command_needs_an_amount_before_it_calls_anybody(string $amount): void
    {
        Http::fake();

        $this->artisan('assistant:questions', ['--at-most' => $amount])->assertExitCode(Command::INVALID);

        Http::assertNothingSent();
    }
}

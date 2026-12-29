<?php

namespace App\Console;

use App\Services\shared\ChatbotService;
use Illuminate\Http\Client\Events\RequestSending;
use Illuminate\Http\Client\Events\ResponseReceived;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Event;
use RuntimeException;

/**
 * What one run of assistant:questions costs, and the end of it before it costs more than allowed. The provider can serve
 * another model after the health check.
 */
final class AssistantCost
{
    // Standard USD per million tokens, https://ai.google.dev/gemini-api/docs/pricing#gemini-helium (2026-12-29).
    private const MODEL = 'gemini-helium';

    private const INPUT = 1.50;

    private const CACHED = 0.075;

    private const OUTPUT = 7.50;

    /** Dollars kept for one more call, and what a call without a readable bill counts as: 10,000 tokens in and 4,600 out. */
    public const RESERVE = 0.05;

    /** Another question would be refused as well. */
    private const REFUSED = ['provider_rate_limited', 'provider_auth', 'provider_error', 'llm_not_configured'];

    /** @var list<array{path: string, input: int, cached: int, output: int, lost: bool}> */
    private array $calls = [];

    /** A call whose answer has not come. */
    private ?string $waiting = null;

    /** Why no further call may be sent. */
    private ?string $stopped = null;

    private function __construct(private readonly float $cap) {}

    public static function watch(ChatbotService $chatbot, float $cap): self
    {
        if (($chatbot->health()['model'] ?? null) !== self::MODEL) {
            throw new RuntimeException('Cannot verify the chatbot model against the price list. No questions asked.');
        }

        $cost = new self($cap);
        $url = rtrim((string) config('services.chatbot.url'), '/').'/';
        Event::listen(RequestSending::class, function (RequestSending $event) use ($cost, $url): void {
            if (str_starts_with($event->request->url(), $url)) {
                $cost->begin((string) parse_url($event->request->url(), PHP_URL_PATH));
            }
        });
        Event::listen(ResponseReceived::class, function (ResponseReceived $event) use ($cost, $url): void {
            if (str_starts_with($event->request->url(), $url)) {
                $cost->end($event->response);
            }
        });

        return $cost;
    }

    /** Before every call: an agent's step in the middle of an answer is stopped too. */
    private function begin(string $path): void
    {
        $this->closeLost();
        $reserve = max([self::RESERVE, ...array_map(self::ceilingOf(...), $this->calls)]);
        if ($this->stopped === null && $this->ceiling() + $reserve > $this->cap) {
            $this->stopped = sprintf('The next call may not fit into $%.2f.', $this->cap);
        }
        if ($this->stopped !== null) {
            throw new RuntimeException($this->stopped);
        }
        $this->waiting = $path;
    }

    private function end(Response $response): void
    {
        $path = (string) $this->waiting;
        $usage = json_decode($response->header('X-Assistant-Usage'), true);
        if ($response->failed()) {
            // Without a bill the call counts as dear as one can be. A refusal would come again.
            $this->closeLost();
            if (in_array($response->json('detail.code'), self::REFUSED, true)) {
                $this->stopped = 'The provider refused a call: '.$response->json('detail.code').'.';
            }

            return;
        }
        $this->waiting = null;
        $counts = array_map(fn (string $key): mixed => $usage[$key] ?? null, ['input' => 'input', 'cached' => 'cached', 'output' => 'output']);
        $isPriced = ($usage['requested'] ?? null) === self::MODEL && ($usage['served'] ?? null) === self::MODEL
            && array_all($counts, fn (mixed $count): bool => is_int($count) && $count >= 0) && $counts['cached'] <= $counts['input'];
        if (! $isPriced) {
            $this->waiting = $path;
            $this->closeLost();
            $this->stopped = 'Cannot price the last chatbot call. Check its model and token usage before continuing.';

            return;
        }
        $this->calls[] = ['path' => $path, ...$counts, 'lost' => false];
    }

    /** A time that ran out can leave a paid call without an answer. */
    private function closeLost(): void
    {
        if ($this->waiting !== null) {
            $this->calls[] = ['path' => $this->waiting, 'input' => 0, 'cached' => 0, 'output' => 0, 'lost' => true];
            $this->waiting = null;
        }
    }

    public function stopped(): ?string
    {
        return $this->stopped;
    }

    /**
     * What the calls from this one on cost, such as those of one question.
     *
     * @return array{calls: int, lost: int, input: int, cached: int, output: int, price: float, ceiling: float}
     */
    public function since(int $call = 0): array
    {
        $this->closeLost();
        $calls = collect($this->calls)->slice($call);
        $sums = ['input' => $calls->sum('input'), 'cached' => $calls->sum('cached'), 'output' => $calls->sum('output')];
        $ceiling = (float) $calls->sum(self::ceilingOf(...));

        return [
            'calls' => $calls->count(), 'lost' => $calls->where('lost', true)->count(), ...$sums,
            'price' => $ceiling - $sums['cached'] * (self::INPUT - self::CACHED) / 1_000_000, 'ceiling' => $ceiling,
        ];
    }

    public function ceiling(): float
    {
        return $this->since()['ceiling'];
    }

    /** @param  array{input: int, output: int, lost: bool}  $call  priced as if nothing had been cached */
    private static function ceilingOf(array $call): float
    {
        return $call['lost'] ? self::RESERVE : ($call['input'] * self::INPUT + $call['output'] * self::OUTPUT) / 1_000_000;
    }
}

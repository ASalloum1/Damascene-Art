<?php

namespace App\Console;

use App\Services\shared\ChatbotService;
use Illuminate\Http\Client\Events\RequestSending;
use Illuminate\Http\Client\Events\ResponseReceived;
use Illuminate\Support\Facades\Event;
use RuntimeException;

/** List prices for one run of assistant:questions. The provider can serve another model after the health check. */
final class AssistantCost
{
    // Standard USD per million tokens, https://ai.google.dev/gemini-api/docs/pricing#gemini-helium (2026-12-29).
    private const MODEL = 'gemini-helium';

    private const INPUT = 1.50;

    private const CACHED = 0.075;

    private const OUTPUT = 7.50;

    private int $input = 0;

    private int $output = 0;

    private int $cached = 0;

    private bool $complete = true;

    public static function watch(ChatbotService $chatbot): self
    {
        if (($chatbot->health()['model'] ?? null) !== self::MODEL) {
            throw new RuntimeException('Cannot verify the chatbot model against the price list. No questions asked.');
        }

        $cost = new self;
        $url = rtrim((string) config('services.chatbot.url'), '/').'/';
        Event::listen(RequestSending::class, function (RequestSending $event) use ($cost, $url): void {
            if (str_starts_with($event->request->url(), $url)) {
                $cost->requireComplete();
                // A timeout may leave a paid call without a response.
                $cost->complete = false;
            }
        });
        Event::listen(ResponseReceived::class, function (ResponseReceived $event) use ($cost, $url): void {
            if (str_starts_with($event->request->url(), $url)) {
                $cost->record(json_decode($event->response->header('X-Assistant-Usage'), true));
            }
        });

        return $cost;
    }

    private function record(mixed $usage): void
    {
        if (($usage['requested'] ?? null) !== self::MODEL || ($usage['served'] ?? null) !== self::MODEL) {
            return;
        }
        foreach (['input', 'output', 'cached'] as $key) {
            if (! is_int($usage[$key] ?? null) || $usage[$key] < 0) {
                return;
            }
        }
        if ($usage['cached'] > $usage['input']) {
            return;
        }

        $this->input += $usage['input'];
        $this->output += $usage['output'];
        $this->cached += $usage['cached'];
        $this->complete = true;
    }

    public function requireComplete(): void
    {
        if (! $this->complete) {
            throw new RuntimeException('Cannot price the last chatbot call. Check its model and token usage before continuing.');
        }
    }

    public function price(): float
    {
        return $this->ceiling() - $this->cached * (self::INPUT - self::CACHED) / 1_000_000;
    }

    public function ceiling(): float
    {
        $this->requireComplete();

        return ($this->input * self::INPUT + $this->output * self::OUTPUT) / 1_000_000;
    }
}

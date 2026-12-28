<?php

namespace App\Services\assistant;

use App\Models\Customer;
use App\Services\shared\ChatbotService;
use App\Support\Storefront;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * The shop's assistant (#199, ADR 0067). The conversation agent answers from the store's own texts, or hands the
 * question over to an agent for this one answer. The models only choose; what they say is checked here before a
 * customer reads it.
 */
final class Assistant
{
    /** The agents, by the name that the chatbot service knows them by. */
    private const AGENTS = [
        'products' => ProductAgent::class,
        'orders' => OrdersAgent::class,
    ];

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly ProductFinder $finder,
    ) {}

    /**
     * @param  list<array{role: string, content: string, products?: list<int>, orders?: list<int>, asked?: bool}>  $history
     * @param  Customer|null  $customer  who asks, when they are signed in
     * @return Answer|null null when the assistant cannot be reached
     */
    public function answer(string $message, string $sessionId, array $history, ?Customer $customer = null): ?Answer
    {
        $deadline = CarbonImmutable::now()->addSeconds((int) config('services.chatbot.timeout'));
        $question = new Question($message, $sessionId, $history, $deadline, $this->finder->byIds(Question::shownIds($history)), $customer);
        $said = $this->chatbot->chat($question, array_keys(self::AGENTS));
        if ($said === null) {
            return null;
        }

        $name = $said['handover']['agent'] ?? '';
        $agent = self::AGENTS[$name] ?? null;
        if ($agent === null) {
            return new Answer($this->checked($said['response'], $question, $said['store_amounts']) ?: Sentences::say('elsewhere', $said['language']));
        }

        $answer = $this->fromAgent($agent, $question, $said['language']) ?? new Answer(Sentences::say("failed.$name", $said['language']));

        return $answer->withAlso($this->checked($said['handover']['also'], $question, $said['store_amounts']));
    }

    /** @param  class-string<Agent>  $agent */
    private function fromAgent(string $agent, Question $question, string $language): ?Answer
    {
        try {
            return app($agent)->answer($question, $language);
        } catch (Throwable $exception) {
            report($exception);

            return null;
        }
    }

    /** @param  list<float>  $storeAmounts */
    private function checked(string $text, Question $question, array $storeAmounts): string
    {
        $check = AnswerCheck::aboutTheStore($question->customerWords(), $question->shownBefore, $storeAmounts, parse_url(Storefront::url(), PHP_URL_HOST) ?: null);
        $kept = $check->keep($text);
        if ($kept !== $text) {
            Log::notice('Assistant::checked took a sentence out of an answer.', ['agent' => 'conversation', 'faults' => $check->faults($text)]);
        }

        return $kept;
    }
}

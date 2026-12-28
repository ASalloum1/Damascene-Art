<?php

namespace App\Services\assistant;

use App\Services\shared\ChatbotService;
use App\Support\Storefront;
use Carbon\CarbonImmutable;
use Throwable;

/**
 * The shop's assistant (#199, ADR 0067). The conversation agent answers from the store's own texts, or hands the
 * question over to a specialist. The models only choose; what they say is checked here before a customer reads it.
 */
final class Assistant
{
    /** The specialists, by the name that the chatbot service knows them by. */
    private const AGENTS = [
        'products' => ProductAgent::class,
    ];

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly ProductFinder $finder,
    ) {}

    /**
     * @param  list<array{role: string, content: string, products?: list<int>}>  $history
     * @return Answer|null null when the assistant cannot be reached
     */
    public function answer(string $message, string $sessionId, array $history): ?Answer
    {
        $question = new Question($message, $sessionId, $history, CarbonImmutable::now()->addSeconds((int) config('services.chatbot.timeout', 55)));
        $said = $this->chatbot->chat($question, array_keys(self::AGENTS));
        if ($said === null) {
            return null;
        }

        $agent = self::AGENTS[$said['handover']['agent'] ?? ''] ?? null;
        if ($agent === null) {
            return new Answer($this->checked($said['response'], $question, $said) ?: $this->wayToTheShop($said['language']));
        }

        $rest = $this->checked($said['handover']['rest'], $question, $said);
        $answer = $this->fromAgent($agent, $question, $said['language']);

        return $answer === null
            ? $this->withoutAgent($question, $said['language'])
            : new Answer(self::paragraphs($rest, $answer->text), $answer->products);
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

    /** What the assistant says without its specialists, and where the shop is. */
    private function withoutAgent(Question $question, string $language): Answer
    {
        $said = $this->chatbot->chat($question, []);
        $text = $said === null ? '' : $this->checked($said['response'], $question, $said);

        return new Answer(self::paragraphs($text, $this->wayToTheShop($language)));
    }

    /** @param  array{store_amounts: list<float>}  $said */
    private function checked(string $text, Question $question, array $said): string
    {
        return AnswerCheck::aboutTheStore($question->customerWords(), $this->finder->byIds($question->shownIds()), $said['store_amounts'])->keep($text);
    }

    private function wayToTheShop(string $language): string
    {
        return trans('assistant.shop', ['shop' => Storefront::url('shop')], $language);
    }

    private static function paragraphs(string ...$texts): string
    {
        return implode("\n\n", array_filter($texts, filled(...)));
    }
}

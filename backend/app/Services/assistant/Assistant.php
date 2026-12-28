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
    public const AGENTS = [
        'products' => ProductAgent::class,
        'orders' => OrdersAgent::class,
        'person' => PersonAgent::class,
        'picture' => PictureAgent::class,
    ];

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly ProductFinder $finder,
        private readonly PersonAgent $person,
    ) {}

    /**
     * @param  list<array{role: string, content: string, products?: list<int>, orders?: list<int>, asked?: bool, weak?: bool, picture?: array<string, mixed>}>  $history
     * @param  Customer|null  $customer  who asks, when they are signed in
     * @param  int|null  $page  the product whose page is open beside the conversation
     * @return Answer|null null when the assistant cannot be reached
     */
    public function answer(string $message, string $sessionId, array $history, ?Customer $customer = null, ?int $page = null): ?Answer
    {
        $deadline = CarbonImmutable::now()->addSeconds((int) config('services.chatbot.timeout'));
        $question = new Question($message, $sessionId, $history, $deadline, $this->finder->byIds(Question::shownIds($history)), $customer, $page === null ? null : $this->finder->byIds([$page])[0] ?? null);
        $offered = array_values(array_intersect(array_keys(self::AGENTS), config('services.chatbot.agents')));
        $said = $this->chatbot->chat($question, $offered);
        if ($said === null) {
            return null;
        }

        $answer = $said['handover'] === null
            ? $this->ordinary($said['response'], $question, $said['language'], $said['store_amounts'])
            : $this->fromAgent($said['handover'], $question, $said['language'])->with(['also' => $this->checked($said['handover']['also'], $question, $said['store_amounts'])]);
        $needsAPerson = in_array('person', $offered, true) && (PersonAgent::isWanted($message) || ($answer->weak && $question->lastWasWeak()));

        return $answer->person === null && $needsAPerson ? $this->person->addTo($answer, $question, $said['language']) : $answer;
    }

    /** @param  list<float>  $storeAmounts */
    private function ordinary(string $text, Question $question, string $language, array $storeAmounts): Answer
    {
        $kept = $this->checked($text, $question, $storeAmounts);
        if (AnswerCheck::asksWhichShell($question->message) && ! AnswerCheck::tellsOfBothShells($kept)) {
            $kept = trim(Sentences::say('shell', $language)."\n\n".$kept);
        }

        return new Answer($kept ?: Sentences::say('elsewhere', $language), weak: $kept === '');
    }

    /** @param  array{agent: string, details: array<string, string>}  $handover */
    private function fromAgent(array $handover, Question $question, string $language): Answer
    {
        $failed = new Answer(Sentences::say("failed.{$handover['agent']}", $language), weak: true);
        try {
            return app(self::AGENTS[$handover['agent']])->answer($question, $language, $handover['details']) ?? $failed;
        } catch (Throwable $exception) {
            report($exception);

            return $failed;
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

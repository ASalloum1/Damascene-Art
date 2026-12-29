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

        if (in_array('person', $offered, true) && ($reply = $this->person->reply($question, $said['language']))) {
            return $reply;
        }

        $answer = $said['handover'] === null ? null : $this->fromAgent($said['handover'], $question, $said['language']);
        $facts = array_diff(OwnerFacts::asked($question), $answer->settled ?? []);
        $ours = array_map(fn (string $fact): string => Sentences::say($fact, $said['language']), $facts);
        $kept = $this->checked($said['handover']['also'] ?? $said['response'], $question, $said['store_amounts']);
        $words = implode("\n\n", array_filter([...$ours, $kept], filled(...)));
        $answer = $answer?->with(['also' => $words]) ?? new Answer($words ?: Sentences::say('elsewhere', $said['language']), weak: $words === '');

        return $answer->person === null && $this->needsAPerson($question, $answer->weak) ? $this->person->addTo($answer, $question, $said['language']) : $answer;
    }

    private function needsAPerson(Question $question, bool $weak): bool
    {
        return in_array('person', config('services.chatbot.agents'), true)
            && (PersonAgent::isWanted($question->message) || ($weak && $question->lastWasWeak()));
    }

    /** @param  array{agent: string, details: array<string, string>}  $handover */
    private function fromAgent(array $handover, Question $question, string $language): Answer
    {
        $isAboutOrders = in_array($handover['agent'], ['orders', 'person'], true);
        $failed = new Answer(Sentences::say("failed.{$handover['agent']}", $language), orders: $isAboutOrders ? [] : null, weak: true);
        try {
            return app(self::AGENTS[$handover['agent']])->answer($question, $language, $handover['details']) ?? $failed;
        } catch (AssistantUnavailable $exception) {
            if ($this->needsAPerson($question, weak: true)) {
                return $this->person->answer($question, $language, []);
            }

            throw $exception;
        } catch (Throwable $exception) {
            report($exception);

            return $failed;
        }
    }

    /** @param  list<float>  $storeAmounts */
    private function checked(string $text, Question $question, array $storeAmounts): string
    {
        $check = AnswerCheck::aboutTheStore($question->customerWords(), $question->shownBefore, $storeAmounts, parse_url(Storefront::url(), PHP_URL_HOST) ?: null, OwnerFacts::asked($question));
        $kept = $check->keep($text);
        if ($kept !== $text) {
            Log::notice('Assistant::checked took a sentence out of an answer.', ['agent' => 'conversation', 'faults' => $check->faults($text)]);
        }

        return $kept;
    }
}

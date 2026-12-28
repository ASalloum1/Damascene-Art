<?php

namespace App\Services\assistant;

use App\Models\Customer;
use Carbon\CarbonImmutable;

/** One question of a customer with the conversation before it, and the moment by which every agent together has to be done (#199). */
final readonly class Question
{
    /** The products of the last answers that a follow-up («the second one, but cheaper») can mean. */
    private const REMEMBERED = 9;

    /**
     * @param  list<array{role: string, content: string, products?: list<int>, orders?: list<int>, asked?: bool, weak?: bool}>  $history
     * @param  list<FoundProduct>  $shownBefore  the products of the answers before, as the shop has them now
     * @param  Customer|null  $customer  who is signed in
     */
    public function __construct(
        public string $message,
        public string $sessionId,
        public array $history,
        public CarbonImmutable $deadline,
        public array $shownBefore = [],
        public ?Customer $customer = null,
    ) {}

    public function secondsLeft(): float
    {
        return max(0.0, CarbonImmutable::now()->diffInMilliseconds($this->deadline, false) / 1000);
    }

    /** @return list<string> everything the customer has said in this conversation */
    public function customerWords(): array
    {
        $said = array_filter($this->history, fn (array $turn): bool => $turn['role'] === 'user');

        return [...array_column($said, 'content'), $this->message];
    }

    /** The last answer asked the customer something: a second question in a row would be an interview. */
    public function askedLast(): bool
    {
        $answers = array_filter($this->history, fn (array $turn): bool => $turn['role'] === 'assistant');

        return array_last($answers)['asked'] ?? false;
    }

    public function lastWasWeak(): bool
    {
        $answers = array_filter($this->history, fn (array $turn): bool => $turn['role'] === 'assistant');

        return array_last($answers)['weak'] ?? false;
    }

    /** @return list<FoundProduct> what «a little cheaper» is measured against */
    public function shownLast(): array
    {
        $ids = array_last(array_filter(array_column($this->history, 'products'))) ?? [];

        return array_values(array_filter($this->shownBefore, fn (FoundProduct $product): bool => in_array($product->id, $ids, true)));
    }

    /**
     * @param  list<array{role: string, content: string, products?: list<int>}>  $history
     * @return list<int> the newest first
     */
    public static function shownIds(array $history): array
    {
        $newestFirst = array_reverse(array_column($history, 'products'));

        return array_slice(array_values(array_unique(array_merge(...$newestFirst, ...[[]]))), 0, self::REMEMBERED);
    }
}

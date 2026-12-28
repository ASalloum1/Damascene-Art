<?php

namespace App\Services\assistant;

use Carbon\CarbonImmutable;

/** One question of a customer with the conversation before it, and the moment by which every agent together has to be done (#199). */
final readonly class Question
{
    /** The products of the last answers that a follow-up («the second one, but cheaper») can mean. */
    private const REMEMBERED = 9;

    /** @param  list<array{role: string, content: string, products?: list<int>}>  $history */
    public function __construct(
        public string $message,
        public string $sessionId,
        public array $history,
        public CarbonImmutable $deadline,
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

    /** @return list<int> the newest first */
    public function shownIds(): array
    {
        $newestFirst = array_reverse(array_column($this->history, 'products'));

        return array_slice(array_values(array_unique(array_merge(...$newestFirst, ...[[]]))), 0, self::REMEMBERED);
    }
}

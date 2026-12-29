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
     * @param  list<array{role: string, content: string, products?: list<int>, orders?: list<int>, asked?: bool, weak?: bool, picture?: array<string, mixed>}>  $history
     * @param  list<FoundProduct>  $shownBefore  the products of the answers before, as the shop has them now
     * @param  Customer|null  $customer  who is signed in
     * @param  FoundProduct|null  $page  the product whose page is open beside the conversation
     */
    public function __construct(
        public string $message,
        public string $sessionId,
        public array $history,
        public CarbonImmutable $deadline,
        public array $shownBefore = [],
        public ?Customer $customer = null,
        public ?FoundProduct $page = null,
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

    /**
     * Follow the cards in this answer, even when the same products or orders appeared in another order before.
     * Only the shop's current records decide which ids from the browser count.
     *
     * @template T
     *
     * @param  list<int>  $ids
     * @param  array<int, T>  $known
     * @return list<T>
     */
    public static function inDisplayOrder(array $ids, array $known): array
    {
        $shown = [];
        foreach (array_unique($ids) as $id) {
            if (isset($known[$id])) {
                $shown[] = $known[$id];
            }
        }

        return $shown;
    }

    /** @return list<FoundProduct> the products of the last answer that showed any */
    public function shownLast(): array
    {
        return $this->known(array_last(array_filter(array_map(self::productsOf(...), $this->history))) ?? []);
    }

    /** @return list<FoundProduct> the same, or the one of them that the customer chose on the card of a picture */
    public function meantLast(): array
    {
        return $this->known($this->lastProductIds());
    }

    /**
     * The one product that the customer speaks of, or null when it could be another: the page of one is open and the last
     * answer showed others, or it showed several. One that went out of the shop does not turn a choice of two into a choice of one.
     */
    public function oneProduct(): ?FoundProduct
    {
        $ids = $this->lastProductIds();

        return match (true) {
            $this->page !== null => $this->isAboutPage() ? $this->page : null,
            count($ids) === 1 => $this->known($ids)[0] ?? null,
            default => null,
        };
    }

    /** @return list<int> */
    private function lastProductIds(): array
    {
        return array_last(array_filter(array_map(self::meantIn(...), $this->history))) ?? [];
    }

    /**
     * What «a little cheaper» is measured against: the product whose page is open, when the customer came to it from the last
     * products or has spoken of something else since. Otherwise the last products, together.
     *
     * @return list<FoundProduct>
     */
    public function meantByCheaper(): array
    {
        return $this->isAboutPage() ? [$this->page] : $this->meantLast();
    }

    private function isAboutPage(): bool
    {
        $answers = array_filter($this->history, fn (array $turn): bool => $turn['role'] === 'assistant');
        $justShown = self::meantIn(array_last($answers) ?? []);

        return $this->page !== null && ($justShown === [] || in_array($this->page->id, $justShown, true));
    }

    /**
     * The last card for a picture (PictureCard), with what the customer chose on it. Without the product of a card
     * that is no longer in the shop there is none.
     *
     * @return array{kind: string, product: int|null, text: string, hand: string|null, craft: string|null, wish: string}|null
     */
    public function lastPicture(): ?array
    {
        $card = array_last(array_filter(array_column($this->history, 'picture')));
        $product = $card['product'] ?? null;
        if ($card === null || ($product !== null && ! in_array($product, array_column($this->shownBefore, 'id'), true))) {
            return null;
        }

        return ['kind' => $card['kind'], 'product' => $product, 'text' => $card['text'] ?? '', 'hand' => $card['hand'] ?? null, 'craft' => $card['craft'] ?? null, 'wish' => $card['wish'] ?? ''];
    }

    /**
     * @param  list<int>  $ids
     * @return list<FoundProduct>
     */
    private function known(array $ids): array
    {
        return self::inDisplayOrder($ids, array_column($this->shownBefore, null, 'id'));
    }

    /**
     * @param  array<string, mixed>  $turn
     * @return list<int> the product on the card of a picture, which the customer chose, or else the rows
     */
    public static function meantIn(array $turn): array
    {
        return isset($turn['picture']['product']) ? [$turn['picture']['product']] : self::productsOf($turn);
    }

    /**
     * @param  array<string, mixed>  $turn
     * @return list<int> the products in the rows and on the card of an answer
     */
    public static function productsOf(array $turn): array
    {
        return array_values(array_filter([...($turn['products'] ?? []), $turn['picture']['product'] ?? null]));
    }

    /**
     * @param  list<array<string, mixed>>  $history
     * @return list<int> the newest first
     */
    public static function shownIds(array $history): array
    {
        $newestFirst = array_reverse(array_map(self::productsOf(...), $history));

        return array_slice(array_values(array_unique(array_merge(...$newestFirst, ...[[]]))), 0, self::REMEMBERED);
    }
}

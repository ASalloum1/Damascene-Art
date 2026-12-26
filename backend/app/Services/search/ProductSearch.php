<?php

namespace App\Services\search;

/**
 * Finds the products that a customer's words name, the closest first (#418, ADR 0062). It only
 * names products: whether one shows, its stock and its price stay with the shop's own rules.
 */
class ProductSearch
{
    /** Shorter words have too many neighbours: «علكة» is not «علبة» with a mistake. */
    private const LETTERS_FOR_A_MISTAKE = 5;

    public function __construct(
        private readonly ProductSearchIndex $index,
    ) {}

    /**
     * The engine answers when it can. Words it has nothing for are looked up in the database
     * too: a mistake in a word's first letter, or a word too many, is more than it forgives.
     *
     * @return list<int> product ids
     */
    public function ids(string $query): array
    {
        $words = SearchText::typed($query);

        return $words === [] ? [] : ($this->index->find(array_map(SearchText::singular(...), $words)) ?: $this->fromTheDatabase($words));
    }

    /**
     * Products that have the most of the typed words: all of them when one does, so a word too
     * many («بدي صندوق») still finds the rest. When none has all, the word that names the product
     * leads: the first one in Arabic («مزهرية خشب»), the last one in English («wooden vase»).
     *
     * @param  list<string>  $words
     * @return list<int>
     */
    private function fromTheDatabase(array $words): array
    {
        $words = preg_match('/[a-z]/', $words[0]) === 1 ? array_reverse($words) : $words;
        $found = [];
        foreach (ProductSearchDocument::ofTheShop() as $id => $document) {
            $distances = array_filter(array_map(fn (string $word): ?int => $this->closest($word, $document), $words), is_int(...));
            if ($distances !== []) {
                $found[count($distances)][$id] = [array_key_first($distances), array_sum($distances)];
            }
        }
        if ($found === []) {
            return [];
        }
        $best = $found[max(array_keys($found))];
        asort($best);

        return array_keys($best);
    }

    /**
     * A plural's end or an «ال» may only look like one: «brsas» is «brass» with a mistake, and
     * «الصن» is the beginning of «الصندوق».
     *
     * @param  array<string, int|string>  $document
     */
    private function closest(string $typed, array $document): ?int
    {
        foreach (array_unique([SearchText::singular($typed), $typed, (string) preg_replace('/^ال(?=.{2})/u', '', $typed)]) as $word) {
            $distance = $this->distance($word, $document);
            if ($distance !== null) {
                return $distance;
            }
        }

        return null;
    }

    /**
     * How far a word is from a product: first by the field that has it, then whole word,
     * beginning of a word, word with one mistake. Null when the product does not have it.
     *
     * @param  array<string, int|string>  $document
     */
    private function distance(string $typed, array $document): ?int
    {
        foreach (ProductSearchDocument::FIELDS as $rank => $field) {
            $closest = null;
            foreach (explode(' ', (string) $document[$field]) as $word) {
                $distance = match (true) {
                    $word === $typed => 0,
                    str_starts_with($word, $typed) => 1,
                    $this->isOneMistake($typed, $word) => 2,
                    default => null,
                };
                $closest = $distance === null ? $closest : min($distance, $closest ?? $distance);
            }
            if ($closest !== null) {
                return $rank * 3 + $closest;
            }
        }

        return null;
    }

    /** One letter too many, missing, wrong, or two next to each other the wrong way round. */
    private function isOneMistake(string $typed, string $word): bool
    {
        $typed = mb_str_split($typed);
        $word = mb_str_split($word);
        if (max(count($typed), count($word)) < self::LETTERS_FOR_A_MISTAKE || abs(count($typed) - count($word)) > 1) {
            return false;
        }

        $at = 0;
        while (isset($typed[$at], $word[$at]) && $typed[$at] === $word[$at]) {
            $at++;
        }
        $typedRest = array_slice($typed, $at);
        $wordRest = array_slice($word, $at);

        return array_slice($typedRest, 1) === $wordRest
            || $typedRest === array_slice($wordRest, 1)
            || array_slice($typedRest, 1) === array_slice($wordRest, 1)
            || (array_reverse(array_slice($typedRest, 0, 2)) === array_slice($wordRest, 0, 2)
                && array_slice($typedRest, 2) === array_slice($wordRest, 2));
    }
}

<?php

namespace App\Services\assistant;

/**
 * What a customer wants, as the product agent's model filled it in (#199). The model may write anything,
 * so every value is checked here and an unusable one is left out.
 */
final readonly class ProductWish
{
    public const ORDERS = ['best', 'cheapest', 'dearest'];

    private const LONGEST_WORDS = 100;

    /**
     * @param  list<int>  $categoryIds
     * @param  'cheaper'|'dearer'|null  $relative  the bound is the price of what was shown last, and nothing beyond it will do
     */
    private function __construct(
        public string $words,
        public array $categoryIds,
        public ?float $minPrice,
        public ?float $maxPrice,
        public bool $availableOnly,
        public string $order,
        public ?string $relative = null,
    ) {}

    /**
     * @param  array<string, mixed>  $wish
     * @param  list<int>  $shopCategories  the ids of the categories that the model could choose from
     * @param  list<FoundProduct>  $shownLast  what «a little cheaper» is measured against
     * @param  self|null  $earlier  the search before this one, for the same question: its bounds hold, or the model would widen a budget by itself
     */
    public static function fromModel(array $wish, array $shopCategories, array $shownLast = [], ?self $earlier = null): self
    {
        $words = $wish['words'] ?? '';
        $categories = array_filter((array) ($wish['category_ids'] ?? []), is_numeric(...));
        $prices = array_filter(array_column($shownLast, 'price'));
        $relative = $earlier?->relative ?? (in_array($wish['relative'] ?? null, ['cheaper', 'dearer'], true) && $prices !== [] ? $wish['relative'] : null);
        $bounded = $earlier?->hasPrice() ?? false;
        $order = in_array($wish['order'] ?? null, self::ORDERS, true) ? $wish['order'] : 'best';
        if ($relative === null && $order === 'best') {
            // What was shown is gone, and its price with it: then the cheapest there is answers «في أرخص؟».
            $order = match ($wish['relative'] ?? null) {
                'cheaper' => 'cheapest',
                'dearer' => 'dearest',
                default => $order,
            };
        }

        return new self(
            is_string($words) ? trim(mb_substr(mb_scrub($words), 0, self::LONGEST_WORDS)) : '',
            array_values(array_intersect($shopCategories, array_map(intval(...), $categories))),
            match (true) {
                $bounded => $earlier->minPrice,
                $relative === 'dearer' => max($prices) + 0.01,
                default => self::price($wish['min_price'] ?? null),
            },
            match (true) {
                $bounded => $earlier->maxPrice,
                $relative === 'cheaper' => min($prices) - 0.01,
                default => self::price($wish['max_price'] ?? null),
            },
            ($wish['available_only'] ?? true) !== false,
            $order,
            $relative,
        );
    }

    public function hasPrice(): bool
    {
        return $this->minPrice !== null || $this->maxPrice !== null;
    }

    /** @return 'within'|'above'|'below' */
    public function placeOf(?float $price): string
    {
        return match (true) {
            $price === null => 'within',
            $this->maxPrice !== null && $price > $this->maxPrice => 'above',
            $this->minPrice !== null && $price < $this->minPrice => 'below',
            default => 'within',
        };
    }

    /** What stands in this category at the lowest price, whatever else the customer wished for. */
    public static function cheapestOf(int $categoryId): self
    {
        return new self('', [$categoryId], null, null, true, 'cheapest');
    }

    /** @param  'cheapest'|'dearest'  $order */
    public function atAnyPrice(string $order): self
    {
        return new self($this->words, $this->categoryIds, null, null, $this->availableOnly, $order);
    }

    private static function price(mixed $price): ?float
    {
        return is_numeric($price) && (float) $price > 0 ? (float) $price : null;
    }
}

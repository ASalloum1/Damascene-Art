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

    /** @param  list<int>  $categoryIds */
    private function __construct(
        public string $words,
        public array $categoryIds,
        public ?float $minPrice,
        public ?float $maxPrice,
        public bool $availableOnly,
        public string $order,
    ) {}

    /**
     * @param  array<string, mixed>  $wish
     * @param  list<int>  $shopCategories  the ids of the categories that the model could choose from
     */
    public static function fromModel(array $wish, array $shopCategories): self
    {
        $words = $wish['words'] ?? '';
        $categories = array_filter((array) ($wish['category_ids'] ?? []), is_numeric(...));

        return new self(
            is_string($words) ? trim(mb_substr(mb_scrub($words), 0, self::LONGEST_WORDS)) : '',
            array_values(array_intersect($shopCategories, array_map(intval(...), $categories))),
            self::price($wish['min_price'] ?? null),
            self::price($wish['max_price'] ?? null),
            ($wish['available_only'] ?? true) !== false,
            in_array($wish['order'] ?? null, self::ORDERS, true) ? $wish['order'] : 'best',
        );
    }

    private static function price(mixed $price): ?float
    {
        return is_numeric($price) && (float) $price > 0 ? (float) $price : null;
    }
}

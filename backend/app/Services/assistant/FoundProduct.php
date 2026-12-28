<?php

namespace App\Services\assistant;

use App\Services\search\SearchText;
use Illuminate\Support\Str;

/** A product that the assistant may show, as the shop has it now (#199). */
final readonly class FoundProduct
{
    /** The letters of a description that the model reads: a list of 24 products has to stay short. */
    private const DETAILS = 300;

    /**
     * @param  float|null  $price  what the customer pays now; null when it is sold out (ADR 0056) or has no price yet
     * @param  float|null  $was  the price before a discount
     * @param  'within'|'above'|'below'  $budget  whether the price is inside the bounds the customer named
     * @param  bool  $matched  false when the words of the wish name nothing in the shop, and this product stands for the rest of the wish
     */
    public function __construct(
        public int $id,
        public string $name,
        public ?string $englishName,
        public ?float $price,
        public ?float $was,
        public bool $available,
        public ?string $details,
        public ?string $detailsEn,
        public ?int $categoryId,
        public ?string $category,
        public string $budget = 'within',
        public ?string $categoryEn = null,
        public bool $matched = true,
    ) {}

    /** @param  array<string, mixed>  $product  as the shop's lists give it (ShopProductResource) */
    public static function fromShop(array $product): self
    {
        $available = (bool) $product['in_stock'];
        $price = (float) $product['price'];
        $was = (float) $product['old_price'];

        return new self(
            (int) $product['id'],
            (string) $product['name'],
            $product['english_name'],
            $available && $price > 0 ? $price : null,
            $available && $was > $price ? $was : null,
            $available,
            $product['details'],
            $product['details_en'],
            $product['category']['id'] ?? null,
            $product['category']['name'] ?? null,
            categoryEn: $product['category']['english_name'] ?? null,
        );
    }

    /** @return array<string, mixed> what the model may know: neither quantities nor anything of the staff */
    public function forModel(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'english_name' => $this->englishName,
            'category' => $this->category,
            'price_usd' => $this->price,
            'price_before_usd' => $this->was,
            'available' => $this->available,
            'budget' => $this->budget,
            // An address in a description could only lead a customer away.
            'details' => Str::limit((string) preg_replace(AnswerCheck::ADDRESS, '', (string) ($this->details ?: $this->detailsEn)), self::DETAILS),
        ];
    }

    /** What a customer can buy has a price, and what they cannot buy shows none. */
    public function isPriced(): bool
    {
        return $this->price !== null || ! $this->available;
    }

    /** Painted tile cannot be engraved, so no name, writing or logo stands on it (the owner, 2026-12-28). */
    public function isTile(): bool
    {
        $words = implode(' ', SearchText::fold(implode(' ', [$this->name, $this->englishName, $this->category, $this->categoryEn])));

        return preg_match('/قيشان|خزف|سيراميك|بورسل|\b(?:tiles?|ceramics?|porcelain|faience)\b/u', $words) === 1;
    }

    /** @param  array{budget?: 'within'|'above'|'below', matched?: bool}  $changes */
    public function with(array $changes): self
    {
        return new self(...[...get_object_vars($this), ...$changes]);
    }
}

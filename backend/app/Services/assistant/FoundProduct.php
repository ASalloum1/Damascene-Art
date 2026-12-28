<?php

namespace App\Services\assistant;

use Illuminate\Support\Str;

/** A product that the assistant may show, as the shop has it now (#199). */
final readonly class FoundProduct
{
    /** The letters of a description that the model reads: a list of 24 products has to stay short. */
    private const DETAILS = 300;

    /**
     * @param  float|null  $price  what the customer pays now; null when it is sold out (ADR 0056)
     * @param  float|null  $was  the price before a discount
     * @param  'within'|'above'|'below'  $budget  whether the price is inside the bounds the customer named
     */
    public function __construct(
        public int $id,
        public string $name,
        public ?string $englishName,
        public ?float $price,
        public ?float $was,
        public bool $available,
        public ?string $image,
        public ?string $details,
        public ?string $detailsEn,
        public ?int $categoryId,
        public ?string $category,
        public string $budget = 'within',
        public ?string $categoryEn = null,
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
            $available ? $price : null,
            $available && $was > $price ? $was : null,
            $available,
            $product['images'][0] ?? $product['image'],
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
            'details' => Str::limit((string) preg_replace('~(?:https?://|www\.)\S+~iu', '', (string) ($this->details ?: $this->detailsEn)), self::DETAILS),
        ];
    }

    /** @param  'above'|'below'  $budget */
    public function outside(string $budget): self
    {
        return new self(...[...get_object_vars($this), 'budget' => $budget]);
    }
}

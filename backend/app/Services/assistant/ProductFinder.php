<?php

namespace App\Services\assistant;

use App\Http\Resources\Products\ShopProductResource;
use App\Models\Product;
use App\Services\customers\CustomerPortalService;
use Illuminate\Support\Collection;

/** The shop's shelves for the assistant: what a customer sees on the shop page, and nothing else (#199). */
final class ProductFinder
{
    /** The most products that the model chooses from. */
    public const MOST = 24;

    /** With fewer products within the budget than one answer shows, the nearest outside it come too: a few, and not far. */
    private const ENOUGH = 3;

    private const NEAREST = 2;

    private const NEAR = 0.25;

    public function __construct(
        private readonly CustomerPortalService $shop,
    ) {}

    /** @return list<FoundProduct> the ones within the bounds first */
    public function find(ProductWish $wish): array
    {
        $named = $wish->words === '' ? collect() : $this->named($wish);
        $byName = $named->isNotEmpty();
        // Words that name nothing here («أمي») are left out: the rest of the wish still holds.
        $products = $byName ? $named : $this->shelf($wish, '');

        $within = $products->filter(fn (FoundProduct $product): bool => $this->isWithin($product, $wish));
        $nearest = $within->count() < self::ENOUGH && $wish->relative === null ? $this->nearest($products, $wish)->take(self::NEAREST) : collect();

        return $this->ordered($within, $wish->order, $byName)->concat($nearest)->take(self::MOST)->values()->all();
    }

    /**
     * @param  list<int>  $ids
     * @return list<FoundProduct> the ones that the shop still has
     */
    public function byIds(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return $this->shop->productsByIds($ids)->map(fn (Product $product): FoundProduct => FoundProduct::fromShop(ShopProductResource::make($product)->resolve()))->all();
    }

    /** @return Collection<int, FoundProduct> what the words name: a sold-out product when nothing else has them */
    private function named(ProductWish $wish): Collection
    {
        $found = $this->shelf($wish, $wish->words);

        return $found->isEmpty() && $wish->availableOnly ? $this->shelf($wish, $wish->words, soldOutOnly: true) : $found;
    }

    /** @return Collection<int, FoundProduct> in the order of the shop's own search */
    private function shelf(ProductWish $wish, string $words, bool $soldOutOnly = false): Collection
    {
        // A price of a sold-out product is shown nowhere (ADR 0056), so it answers no question about one.
        $soldOut = ($soldOutOnly || ! $wish->availableOnly) && $wish->minPrice === null && $wish->maxPrice === null;

        return collect($soldOutOnly ? [] : $this->shop->searchProducts($words)['products'])
            ->concat($soldOut ? $this->shop->searchProducts($words, soldOut: true)['products'] : [])
            ->map(FoundProduct::fromShop(...))
            ->filter(fn (FoundProduct $product): bool => $wish->categoryIds === [] || in_array($product->categoryId, $wish->categoryIds, true));
    }

    private function isWithin(FoundProduct $product, ProductWish $wish): bool
    {
        return ($wish->minPrice === null || $product->price >= $wish->minPrice)
            && ($wish->maxPrice === null || $product->price <= $wish->maxPrice);
    }

    /**
     * @param  Collection<int, FoundProduct>  $named
     * @return Collection<int, FoundProduct>
     */
    private function nearest(Collection $named, ProductWish $wish): Collection
    {
        $above = $wish->maxPrice === null ? collect() : $named
            ->filter(fn (FoundProduct $product): bool => $product->price > $wish->maxPrice && $product->price <= $wish->maxPrice * (1 + self::NEAR))
            ->sortBy('price')->map(fn (FoundProduct $product): FoundProduct => $product->outside('above'));
        $below = $wish->minPrice === null ? collect() : $named
            ->filter(fn (FoundProduct $product): bool => $product->price < $wish->minPrice && $product->price >= $wish->minPrice * (1 - self::NEAR))
            ->sortByDesc('price')->map(fn (FoundProduct $product): FoundProduct => $product->outside('below'));

        return $above->concat($below);
    }

    /**
     * @param  Collection<int, FoundProduct>  $products
     * @return Collection<int, FoundProduct>
     */
    private function ordered(Collection $products, string $order, bool $byName): Collection
    {
        return match (true) {
            $order === 'cheapest' => $products->sortBy(fn (FoundProduct $product): float => $product->price ?? INF),
            $order === 'dearest' => $products->sortByDesc(fn (FoundProduct $product): float => $product->price ?? 0),
            $byName => $products,
            default => $this->fromEveryCategory($products),
        };
    }

    /**
     * The first of each category, then the second of each: a wish that names no product gives a mixed choice.
     *
     * @param  Collection<int, FoundProduct>  $products
     * @return Collection<int, FoundProduct>
     */
    private function fromEveryCategory(Collection $products): Collection
    {
        $places = $products->groupBy('categoryId')->flatMap(fn (Collection $shelf): Collection => $shelf->values()->mapWithKeys(
            fn (FoundProduct $product, int $place): array => ['p'.$product->id => $place],
        ));

        return $products->sortBy(fn (FoundProduct $product): int => $places['p'.$product->id]);
    }
}

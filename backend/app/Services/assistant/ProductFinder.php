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
    private const NEAREST = 2;

    private const NEAR = 0.25;

    public function __construct(
        private readonly CustomerPortalService $shop,
    ) {}

    /** @return list<FoundProduct> the ones within the bounds first */
    public function find(ProductWish $wish): array
    {
        if ($wish->byUse && $wish->categoryIds === []) {
            return [];
        }
        $named = $wish->words === '' ? collect() : $this->named($wish);
        $byName = $named->isNotEmpty();
        // Words that name nothing here («أمي») are left out: the rest of the wish still holds.
        $shelf = $this->shelf($wish, '');
        $products = ($byName ? $this->ofThatKind($named, $shelf) : $shelf)->map(fn (FoundProduct $product): FoundProduct => $product->with([
            'budget' => $wish->placeOf($product->price), 'matched' => $byName || $wish->words === '',
        ]));

        $within = $products->where('budget', 'within');
        $nearest = $within->count() < ProductAgent::MOST_SHOWN && $wish->relative === null ? $this->nearest($products, $wish)->take(self::NEAREST) : collect();

        return $this->ordered($within, $wish, $byName)->concat($nearest)->take(self::MOST)->values()->all();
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

        return $this->shop->productsByIds($ids)->map(fn (Product $product): FoundProduct => FoundProduct::fromShop(ShopProductResource::make($product)->resolve()))
            ->filter(fn (FoundProduct $product): bool => $product->isPriced())->values()->all();
    }

    /** @return Collection<int, FoundProduct> what the words name: a sold-out product when nothing else has them */
    private function named(ProductWish $wish): Collection
    {
        $found = $this->shelf($wish, $wish->words);

        return $found->isEmpty() && $wish->availableOnly ? $this->shelf($wish, $wish->words, soldOutOnly: true) : $found;
    }

    /**
     * A word that most products of a category carry is the name of its kind. «طاولة» means the tables then, and not
     * the keychain «طاولة زهر», which would be the cheapest table.
     *
     * @param  Collection<int, FoundProduct>  $named
     * @param  Collection<int, FoundProduct>  $shelf
     * @return Collection<int, FoundProduct>
     */
    private function ofThatKind(Collection $named, Collection $shelf): Collection
    {
        $all = $shelf->countBy('categoryId');
        $kinds = $named->countBy('categoryId')->filter(fn (int $count, int|string $category): bool => $count * 2 > ($all[$category] ?? 0));

        return $kinds->isEmpty() ? $named : $named->whereIn('categoryId', $kinds->keys());
    }

    /** @return Collection<int, FoundProduct> in the order of the shop's own search */
    private function shelf(ProductWish $wish, string $words, bool $soldOutOnly = false): Collection
    {
        // A price of a sold-out product is shown nowhere (ADR 0056), so it answers no question about one.
        $soldOut = ($soldOutOnly || ! $wish->availableOnly) && $wish->minPrice === null && $wish->maxPrice === null;

        return collect($soldOutOnly ? [] : $this->shop->searchProducts($words)['products'])
            ->concat($soldOut ? $this->shop->searchProducts($words, soldOut: true)['products'] : [])
            ->map(FoundProduct::fromShop(...))
            ->filter(fn (FoundProduct $product): bool => $product->isPriced() && ($wish->categoryIds === [] || in_array($product->categoryId, $wish->categoryIds, true)));
    }

    /**
     * @param  Collection<int, FoundProduct>  $products
     * @return Collection<int, FoundProduct>
     */
    private function nearest(Collection $products, ProductWish $wish): Collection
    {
        return $products->where('budget', 'above')->filter(fn (FoundProduct $product): bool => $product->price <= $wish->maxPrice * (1 + self::NEAR))->sortBy('price')
            ->concat($products->where('budget', 'below')->filter(fn (FoundProduct $product): bool => $product->price >= $wish->minPrice * (1 - self::NEAR))->sortByDesc('price'));
    }

    /**
     * @param  Collection<int, FoundProduct>  $products
     * @return Collection<int, FoundProduct>
     */
    private function ordered(Collection $products, ProductWish $wish, bool $byName): Collection
    {
        return match (true) {
            $wish->order === 'cheapest' => $products->sortBy(fn (FoundProduct $product): float => $product->price ?? INF),
            $wish->order === 'dearest' => $products->sortByDesc(fn (FoundProduct $product): float => $product->price ?? 0),
            $byName => $products,
            $wish->byUse => $products->sortBy($wish->rankForUse(...)),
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

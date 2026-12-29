<?php

namespace App\Services\customers;

use App\Exceptions\VisualSearchUnavailableException;
use App\Jobs\RankSimilarProductsByShape;
use App\Models\Product;
use App\Models\ProductImage;
use App\Services\shared\GalleryImageReader;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Ranks the products whose photos look most like a product's primary photo,
 * using the visual-search service (ADR 0032). The ranking is computed on the
 * queue and kept for a day, so a product page never waits for the service.
 */
class ProductShapeRanking
{
    /** How long a ranking stays before the next page view asks for a new one. */
    public const CACHE_HOURS = 24;

    /** When the index was last filled from the start, or false while it is being filled. */
    private const INDEX_FILLED_AT = 'similar-products:index-filled-at';

    public function __construct(
        private readonly CustomerVisualSearchService $visualSearch,
        private readonly GalleryImageReader $galleryImageReader,
    ) {}

    /** The index lost its photos and gets them again: the rankings from before no longer hold, and a new one would miss products. */
    public static function indexIsBeingFilled(): void
    {
        Cache::forever(self::INDEX_FILLED_AT, false);
    }

    public static function indexIsFull(): void
    {
        if (Cache::get(self::INDEX_FILLED_AT) === false) {
            Cache::forever(self::INDEX_FILLED_AT, now()->timestamp);
        }
    }

    /**
     * Product ids by closest shape, or null when no ranking is ready. When the
     * product's photos are indexed but no ranking is cached, one is queued.
     *
     * @return list<int>|null
     */
    public function rankedIds(Product $product): ?array
    {
        $version = $this->rankableVersion($product);
        if ($version === null) {
            return null;
        }

        $ranked = Cache::get($this->cacheKey($product, $version));
        if (! is_array($ranked)) {
            RankSimilarProductsByShape::dispatch($product->id, $version);

            return null;
        }

        return $ranked;
    }

    /** Runs on the queue: searches with the primary photo and caches the ranking. */
    public function rank(int $productId): void
    {
        $product = Product::query()->with('productImages')->find($productId);
        $version = $product ? $this->rankableVersion($product) : null;
        if ($version === null) {
            return;
        }

        $primary = $this->primaryImage($product);

        try {
            $image = $this->galleryImageReader->read($primary);
            $matches = $this->visualSearch->matches($image['bytes'], 'similar-to-product-'.$product->id.'.'.$image['extension'], $image['mime'], 'whole');
        } catch (VisualSearchUnavailableException|RuntimeException $exception) {
            // The page keeps the category and price rule; the next view after this job asks again.
            Log::warning('ProductShapeRanking.rank could not rank similar products.', [
                'product_id' => $product->id,
                'product_image_id' => $primary->id,
                'exception' => $exception::class,
            ]);

            return;
        }

        $ids = collect($matches)
            ->map(fn (array $match): int => $match['product']->id)
            ->reject(fn (int $id): bool => $id === $product->id)
            ->values()
            ->all();

        // SQLite only: the cache is a table too (CACHE_STORE), and only in a transaction does the worker leave staff
        // requests alone (PoliteSqliteConnection).
        DB::transaction(fn () => Cache::put($this->cacheKey($product, $version), $ids, now()->addHours(self::CACHE_HOURS)));
    }

    /**
     * A version of the product's photos, or null when it has none or the
     * visual-search index has not received all of them yet. It names the
     * filling of the index too.
     */
    private function rankableVersion(Product $product): ?string
    {
        $images = $product->productImages;
        $filledAt = Cache::get(self::INDEX_FILLED_AT, 0);
        if ($images->isEmpty() || $filledAt === false) {
            return null;
        }

        $pending = DB::table('product_image_visual_search_outbox')
            ->whereIn('product_image_id', $images->pluck('id'))
            ->exists();
        if ($pending) {
            return null;
        }

        return sha1($images
            ->sortBy('id')
            ->map(fn (ProductImage $image): string => implode(':', [$image->id, $image->image_path, (int) $image->is_primary, $image->sort_order]))
            ->push($filledAt)
            ->implode('|'));
    }

    private function primaryImage(Product $product): ProductImage
    {
        return $product->productImages
            ->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])
            ->first();
    }

    private function cacheKey(Product $product, string $version): string
    {
        return "similar-products:shape:{$product->id}:{$version}";
    }
}

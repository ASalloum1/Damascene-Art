<?php

namespace App\Services\customers;

use App\Exceptions\VisualSearchUnavailableException;
use App\Http\Resources\Products\VisualSearchMatchResource;
use App\Models\Product;
use App\Models\ProductImage;
use App\Support\ProductKind;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class CustomerVisualSearchService
{
    /** Below this the closest product is not sure enough to tell what kind of product the photo shows. */
    private const SURE_OF_THE_KIND = 0.6;

    /** So many products follow the closest one, whatever their kind, before the others of its kind. */
    private const CLOSE = 3;

    public function __construct(private readonly ProductService $productService) {}

    /**
     * The closest product, then the next closest of any kind, then the others of its kind (ADR 0068).
     *
     * @return array<string, mixed>
     *
     * @throws VisualSearchUnavailableException
     */
    public function search(UploadedFile $file, int $page, int $perPage): array
    {
        $results = $this->inGroups($this->matches(
            $file->getContent(),
            'visual-search-query.'.$file->extension(),
            (string) $file->getMimeType(),
            'auto',
        ));
        $total = count($results);
        $totalPages = max(1, (int) ceil($total / $perPage));

        return [
            'query_id' => random_int(1, 2_147_483_647),
            'service_available' => true,
            /** @var list<VisualSearchMatchResource> */
            'results' => array_slice($results, ($page - 1) * $perPage, $perPage),
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total_pages' => $totalPages,
                'total_results' => $total,
            ],
        ];
    }

    /**
     * Visible products whose gallery images look like this image, one entry per
     * product at its best-matching image, most similar first. The service has
     * already left out hits below its similarity threshold.
     *
     * @param  'auto'|'whole'  $views  `auto` for a customer's photo, where the piece can be small: when the whole photo
     *                                 is not sure, the service compares its parts too (ADR 0069)
     * @return list<array{product: Product, image: ProductImage, score: float}>
     *
     * @throws VisualSearchUnavailableException
     */
    public function matches(string $bytes, string $filename, string $mime, string $views): array
    {
        $serviceUrl = rtrim((string) config('services.visual_search.url'), '/');
        if ($serviceUrl === '') {
            Log::warning('CustomerVisualSearchService has no visual-search service URL configured.');

            throw new VisualSearchUnavailableException('The visual-search service URL is not configured.');
        }

        try {
            $response = Http::connectTimeout(3)
                ->withHeaders(['X-API-Key' => (string) config('services.visual_search.api_key', '')])
                ->timeout(max(1, (int) config('services.visual_search.timeout', 30)))
                ->attach('file', $bytes, $filename, ['Content-Type' => $mime])
                ->post($serviceUrl.'/api/v1/search', ['all_matches' => 'true', 'views' => $views]);
        } catch (Throwable $exception) {
            Log::warning('CustomerVisualSearchService could not reach visual-search.', [
                'exception' => $exception::class,
            ]);

            throw new VisualSearchUnavailableException('The visual-search service could not be reached.', 0, $exception);
        }

        if (! $response->successful() || ! is_array($response->json('results'))) {
            Log::warning('CustomerVisualSearchService received an unsuccessful or invalid response.', [
                'status' => $response->status(),
            ]);

            throw new VisualSearchUnavailableException('The visual-search service answered without a usable result.');
        }

        return $this->groupHits($response->json('results'));
    }

    /**
     * Each group keeps its order, the closest first. Without two products for the group of the kind, or with a closest
     * product that is too unsure to tell the kind, all the matches follow by their closeness alone.
     *
     * @param  list<array{product: Product, image: ProductImage, score: float}>  $matches
     * @return list<array<string, mixed>>
     */
    private function inGroups(array $matches): array
    {
        $closest = array_shift($matches);
        if ($closest === null) {
            return [];
        }

        $kind = $closest['score'] < self::SURE_OF_THE_KIND ? null : ProductKind::of($closest['product']->category);
        $sameKind = array_filter(
            array_slice($matches, self::CLOSE),
            fn (array $match): bool => $kind !== null && ProductKind::of($match['product']->category) === $kind,
        );
        $groups = count($sameKind) < 2
            ? ['closest' => [$closest], 'close' => $matches]
            : ['closest' => [$closest], 'close' => array_slice($matches, 0, self::CLOSE), 'same_kind' => $sameKind];

        $results = [];
        foreach ($groups as $group => $products) {
            foreach ($products as $match) {
                $results[] = VisualSearchMatchResource::make($match['product'], $match['image'], $match['score'], $group, count($results) + 1)->resolve();
            }
        }

        return $results;
    }

    /** @param array<int, mixed> $hits @return list<array{product: Product, image: ProductImage, score: float}> */
    private function groupHits(array $hits): array
    {
        $normalizedHits = collect($hits)
            ->filter(fn (mixed $hit): bool => is_array($hit)
                && isset($hit['item_id'], $hit['score'])
                && is_numeric($hit['item_id'])
                && (int) $hit['item_id'] > 0
                && is_numeric($hit['score'])
                && is_finite((float) $hit['score']))
            ->map(fn (array $hit): array => [
                'item_id' => (int) $hit['item_id'],
                'score' => (float) $hit['score'],
            ])
            ->values();

        if ($normalizedHits->isEmpty()) {
            return [];
        }

        $images = ProductImage::query()
            ->whereIn('id', $normalizedHits->pluck('item_id')->unique())
            ->with('product')
            ->get()
            ->keyBy('id');

        $products = $this->productService
            ->findProductsByIds($images->pluck('product_id')->unique()->map(fn ($id): int => (int) $id)->all())
            ->keyBy('id');

        $bestMatches = [];
        foreach ($normalizedHits as $hit) {
            $image = $images->get($hit['item_id']);
            $product = $image ? $products->get($image->product_id) : null;
            if (! $image || ! $product) {
                continue;
            }

            $existing = $bestMatches[$product->id] ?? null;
            if ($existing && ($existing['score'] > $hit['score']
                || ($existing['score'] === $hit['score'] && $existing['image']->id < $image->id))) {
                continue;
            }

            $bestMatches[$product->id] = ['product' => $product, 'image' => $image, 'score' => $hit['score']];
        }

        $results = array_values($bestMatches);
        usort($results, fn (array $left, array $right): int => $right['score'] <=> $left['score']
            ?: $left['product']->id <=> $right['product']->id);

        return $results;
    }
}

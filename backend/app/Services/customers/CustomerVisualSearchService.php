<?php

namespace App\Services\customers;

use App\Exceptions\VisualSearchUnavailableException;
use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class CustomerVisualSearchService
{
    public function __construct(private readonly ProductService $productService) {}

    /**
     * @return array<string, mixed>
     *
     * @throws VisualSearchUnavailableException
     */
    public function search(UploadedFile $file, int $page, int $perPage): array
    {
        $results = $this->matches(
            $file->getContent(),
            'visual-search-query.'.$file->extension(),
            (string) $file->getMimeType(),
        );
        $total = count($results);
        $totalPages = max(1, (int) ceil($total / $perPage));
        $offset = ($page - 1) * $perPage;
        $pageResults = array_slice($results, $offset, $perPage);

        foreach ($pageResults as $index => &$result) {
            $result['rank'] = $offset + $index + 1;
        }
        unset($result);

        return [
            'query_id' => random_int(1, 2_147_483_647),
            'service_available' => true,
            'results' => $pageResults,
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
     * @return array<int, array<string, mixed>>
     *
     * @throws VisualSearchUnavailableException
     */
    public function matches(string $bytes, string $filename, string $mime): array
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
                ->post($serviceUrl.'/api/v1/search', ['all_matches' => 'true']);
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

    /** @param array<int, mixed> $hits @return array<int, array<string, mixed>> */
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

            $productId = (int) $product->id;
            $matchedImageId = (int) $image->id;
            $existing = $bestMatches[$productId] ?? null;
            if ($existing && ($existing['similarity_score'] > $hit['score']
                || ($existing['similarity_score'] === $hit['score'] && $existing['product_image_id'] < $matchedImageId))) {
                continue;
            }

            $imagesForProduct = $product->images;
            $bestMatches[$productId] = [
                'product' => [
                    'id' => $productId,
                    'name' => $product->name,
                    'price' => (float) ($product->new_price ?? $product->old_price ?? 0),
                    'currency' => 'USD',
                    // Customer availability (location stock or legacy amount).
                    'amount' => (int) $product->amount,
                    'in_stock' => (int) $product->amount > 0,
                    'thumbnail_url' => $imagesForProduct[0] ?? ProductImagePath::url((string) $product->image),
                    'category' => $product->category ? [
                        'id' => (int) $product->category->id,
                        'name' => $product->category->name,
                        'english_name' => $product->category->english_name,
                    ] : null,
                ],
                'product_image_id' => $matchedImageId,
                'matched_image_url' => ProductImagePath::url($image->image_path),
                'similarity_score' => $hit['score'],
                'rank' => 0,
            ];
        }

        $results = array_values($bestMatches);
        usort($results, fn (array $left, array $right): int => $right['similarity_score'] <=> $left['similarity_score']
            ?: $left['product']['id'] <=> $right['product']['id']);

        return $results;
    }
}

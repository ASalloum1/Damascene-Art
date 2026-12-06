<?php

namespace App\Services\customers;

use App\Models\ProductImage;
use App\Support\ProductImagePath;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class CustomerVisualSearchService
{
    private const UNAVAILABLE_MESSAGE = 'خدمة البحث البصري غير متاحة حالياً. حاول مجدداً بعد قليل.';

    public function __construct(private readonly ProductService $productService) {}

    /** @return array<string, mixed> */
    public function search(UploadedFile $file, int $page, int $perPage): array
    {
        $serviceUrl = rtrim((string) config('services.visual_search.url'), '/');
        if ($serviceUrl === '') {
            return $this->unavailable($page, $perPage);
        }

        try {
            $response = Http::connectTimeout(3)
                ->timeout(max(1, (int) config('services.visual_search.timeout', 30)))
                ->attach(
                    'file',
                    $file->getContent(),
                    'visual-search-query.'.$file->extension(),
                    ['Content-Type' => $file->getMimeType()],
                )
                ->post($serviceUrl.'/api/v1/search', ['all_matches' => 'true']);
        } catch (Throwable $exception) {
            Log::warning('CustomerVisualSearchService could not reach visual-search.', [
                'exception' => $exception::class,
            ]);

            return $this->unavailable($page, $perPage);
        }

        if (! $response->successful() || ! is_array($response->json('results'))) {
            Log::warning('CustomerVisualSearchService received an unsuccessful or invalid response.', [
                'status' => $response->status(),
            ]);

            return $this->unavailable($page, $perPage);
        }

        $results = $this->groupHits($response->json('results'));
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
                    'currency' => 'SAR',
                    'thumbnail_url' => $imagesForProduct[0] ?? ProductImagePath::url((string) $product->image),
                    'category' => $product->category ? [
                        'id' => (int) $product->category->id,
                        'name' => $product->category->name,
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

    /** @return array<string, mixed> */
    private function unavailable(int $page, int $perPage): array
    {
        return [
            'query_id' => null,
            'service_available' => false,
            'message' => self::UNAVAILABLE_MESSAGE,
            'results' => [],
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total_pages' => 1,
                'total_results' => 0,
            ],
        ];
    }
}

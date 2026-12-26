<?php

namespace Database\Seeders\Demo;

use App\Services\shared\ProductImageGalleryService;

/**
 * What database/demo/shop.php says, with the parts a product may leave out filled in. A new product
 * needs one entry there and its photos in the photo folder: its stock and its past sales follow.
 */
final readonly class ShopPlan
{
    /** How often a product is picked when its entry does not say. */
    private const USUAL_WEIGHT = 7;

    private const TEXTS = ['name', 'name_en', 'details', 'details_en'];

    /** @var array<string, array<string, mixed>> */
    public array $categories;

    /** @var array<string, array<string, mixed>> */
    public array $products;

    /** @var array<string, array<string, mixed>> */
    public array $branches;

    /** @var array<string, array<string, string>> */
    public array $staff;

    /** @var array<string, list<int>> sales of each place in each month, the running month last */
    public array $months;

    public float $unitsPerSale;

    public string $phone;

    public string $landline;

    /** @param array<string, mixed> $plan */
    public function __construct(array $plan)
    {
        $this->categories = $plan['categories'];
        $this->branches = $plan['branches'];
        $this->staff = $plan['staff'];
        $this->months = $plan['months'];
        $this->unitsPerSale = $plan['units_per_sale'];
        $this->phone = $plan['phone'];
        $this->landline = $plan['landline'];
        $this->products = array_map(fn (array $product): array => [
            ...$product,
            'photos' => array_map(fn (array|string $photo): array => is_array($photo) ? $photo : ['file' => $photo], $product['photos'] ?? []),
            'sells' => ($product['sells'] ?? []) + array_fill_keys(array_keys($plan['months']), self::USUAL_WEIGHT),
            'ends' => $product['ends'] ?? null,
        ], $plan['products']);
    }

    public static function fromFile(): self
    {
        return new self(require database_path('demo/shop.php'));
    }

    /** @return list<string> each missing photo or text by its product, empty when the shop can be built */
    public function problems(ProductPhotos $photos): array
    {
        $problems = [];
        foreach ($this->products as $key => $product) {
            foreach (self::TEXTS as $text) {
                if (trim((string) ($product[$text] ?? '')) === '') {
                    $problems[] = "{$key}: {$text} is empty.";
                }
            }
            if (! is_numeric($product['price'] ?? null) || $product['price'] <= 0) {
                $problems[] = "{$key}: the price is not a positive number.";
            }
            if (! isset($this->categories[$product['category'] ?? ''])) {
                $problems[] = "{$key}: there is no category called ".($product['category'] ?? '(none)').'.';
            }
            if ($product['photos'] === []) {
                $problems[] = "{$key}: it has no photo.";
            }
            if (count($product['photos']) > ProductImageGalleryService::MAX_IMAGES) {
                $problems[] = "{$key}: it has ".count($product['photos']).' photos, and a gallery holds '.ProductImageGalleryService::MAX_IMAGES.'.';
            }
            foreach ($product['photos'] as $photo) {
                if (! $photos->has($photo['file'])) {
                    $problems[] = "{$key}: the photo {$photo['file']} is not in {$photos->folder}.";
                }
            }
        }

        return $problems;
    }

    /** Pieces of the product a place expects to sell in one full month of the plan. */
    public function monthlyDemand(string $product, string $place, int $month): float
    {
        $all = array_sum(array_map(fn (array $other): int => $other['sells'][$place], $this->products));

        return $this->months[$place][$month] * $this->unitsPerSale * $this->products[$product]['sells'][$place] / $all;
    }

    public function demandEverywhere(string $product, int $month): float
    {
        return array_sum(array_map(fn (string $place): float => $this->monthlyDemand($product, $place, $month), array_keys($this->months)));
    }

    /** What the warehouse wants to hold at the start of a month: what every place will ask for, and a little more. */
    public function warehouseStock(string $product, int $month): int
    {
        return (int) ceil($this->demandEverywhere($product, $month) * 1.4) + 5;
    }
}

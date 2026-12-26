<?php

namespace Database\Seeders\Demo;

use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\ProductNameTranslator;
use Illuminate\Support\Facades\Validator;

/**
 * What database/demo/shop.php and products.php say, with the parts a product may leave out filled in. A
 * new product needs one entry in products.php and its photos in the photo folder: its stock and its past
 * sales follow.
 */
final readonly class ShopPlan
{
    /** How often a product is picked when its entry does not say. */
    private const USUAL_WEIGHT = 7;

    /** Customers take up to this price, in dollars, by the two and three: cups, keychains, pocket mirrors. */
    private const SMALL_GIFT = 40;

    /** Of a hundred customers, how many take two pieces of a product that is no small gift. */
    private const TWO_PIECES = 14;

    /** Of a hundred customers, how many take a second product too. */
    private const SECOND_PRODUCT = 35;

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

    public string $phone;

    public string $landline;

    /** @param array<string, mixed> $plan */
    public function __construct(array $plan)
    {
        $this->categories = $plan['categories'];
        $this->branches = $plan['branches'];
        $this->staff = $plan['staff'];
        $this->months = $plan['months'];
        $this->phone = $plan['phone'];
        $this->landline = $plan['landline'];
        $this->products = array_map(fn (array $product): array => [
            ...$product,
            'photos' => $product['photos'] ?? [],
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
            foreach (Validator::make(['name_en' => $product['name_en'] ?? null], ['name_en' => ProductNameTranslator::englishNameRules()])->errors()->all() as $error) {
                $problems[] = "{$key}: {$error}";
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
                if (! $photos->has($photo)) {
                    $problems[] = "{$key}: the photo {$photo} is not in {$photos->folder}.";
                }
            }
        }

        return $problems;
    }

    /** Whether the place has the product at all: the big tables stand in one branch each. */
    public function isSoldAt(string $product, string $place): bool
    {
        return $this->products[$product]['sells'][$place] > 0;
    }

    /** @return list<string> */
    public function branchesWith(string $product): array
    {
        return array_values(array_filter(array_keys($this->branches), fn (string $branch): bool => $this->isSoldAt($product, $branch)));
    }

    /**
     * What one customer of a place takes.
     *
     * @param  array<string, int>  $stock  the pieces they can choose from
     * @return array<string, int> pieces by product, empty when there is nothing to choose from
     */
    public function basket(string $place, array $stock, Dice $dice): array
    {
        $weights = array_filter(array_map(fn (array $product): int => $product['sells'][$place], array_intersect_key($this->products, array_filter($stock))));
        $basket = [];
        foreach (range(1, $dice->happens(self::SECOND_PRODUCT) ? 2 : 1) as $_) {
            $left = array_diff_key($weights, $basket);
            if ($left !== []) {
                $product = $dice->weighted($left);
                $pieces = $this->isSmallGift($product) ? $dice->between(1, 3) : ($dice->happens(self::TWO_PIECES) ? 2 : 1);
                $basket[$product] = min($pieces, $stock[$product]);
            }
        }

        return $basket;
    }

    /** Pieces of the product a place expects to sell in one full month of the plan. */
    public function monthlyDemand(string $product, string $place, int $month): float
    {
        $all = array_sum(array_map(fn (array $other): int => $other['sells'][$place], $this->products));
        $timesTaken = $this->months[$place][$month] * (1 + self::SECOND_PRODUCT / 100) * $this->products[$product]['sells'][$place] / $all;

        return $timesTaken * ($this->isSmallGift($product) ? 2 : 1 + self::TWO_PIECES / 100);
    }

    public function demandEverywhere(string $product, int $month): float
    {
        return array_sum(array_map(fn (string $place): float => $this->monthlyDemand($product, $place, $month), array_keys($this->months)));
    }

    /** What the warehouse wants to hold at the start of a month: what every place will ask for, and a little more unless the product ends. */
    public function warehouseStock(string $product, int $month): int
    {
        $demand = $this->demandEverywhere($product, $month);

        return (int) ceil($this->products[$product]['ends'] === null ? $demand * 1.4 + 5 : $demand);
    }

    private function isSmallGift(string $product): bool
    {
        return $this->products[$product]['price'] <= self::SMALL_GIFT;
    }
}

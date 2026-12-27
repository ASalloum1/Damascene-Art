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

    /** @var array<string, array{at_first: float, pace: list<float>, year: list<int>}> how much each place sells, its pace from Sunday on */
    public array $sales;

    /** @var array<string, list<string>> the days of each feast */
    public array $feasts;

    /** @var list<array{string, int, int, array<string, float>}> what the days around a feast do to the sales of each place */
    public array $feastDays;

    /** @var list<array{days_ago: int, products: list<string>, asked_by?: string}> the products that came after the first day */
    public array $waves;

    /** @var array<string, list<array<string, mixed>>> what the branches asked to change or to add */
    public array $proposals;

    /** @var list<string> the products of the demo film, which the online store always has on its own shelf */
    public array $filmBoxes;

    /** @var array<string, array{arrived: non-empty-list<string>, unlike: string, accidents: non-empty-list<array{string, string}>, repaired: non-empty-list<string>}> what can happen to a piece of each category */
    private array $mishaps;

    public string $phone;

    public string $landline;

    /** @param array<string, mixed> $plan */
    public function __construct(array $plan)
    {
        $this->categories = $plan['categories'];
        $this->staff = $plan['staff'];
        // The plan's week starts on Saturday, and Carbon's on Sunday.
        $this->sales = array_map(fn (array $sales): array => [...$sales, 'pace' => [...array_slice($sales['pace'], 1), $sales['pace'][0]]], $plan['sales']);
        $this->branches = array_combine(array_keys($plan['branches']), array_map(
            fn (string $key, array $branch): array => [...$branch, 'off' => array_keys($this->sales[$key]['pace'], 0)], array_keys($plan['branches']), $plan['branches'],
        ));
        $this->feasts = $plan['feasts'];
        $this->feastDays = $plan['feast_days'];
        $this->waves = $plan['waves'];
        $this->proposals = $plan['proposals'];
        $this->mishaps = $plan['mishaps'];
        $this->filmBoxes = $plan['film_boxes'];
        $this->phone = $plan['phone'];
        $this->landline = $plan['landline'];
        $this->products = array_map(fn (array $product): array => [
            ...$product,
            'photos' => $product['photos'] ?? [],
            'sells' => ($product['sells'] ?? []) + array_fill_keys(array_keys($plan['sales']), self::USUAL_WEIGHT),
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
        foreach (array_count_values(array_merge(...array_column($this->waves, 'products'))) as $key => $times) {
            if (! isset($this->products[$key]) || $times > 1) {
                $problems[] = "{$key}: it arrives {$times} times, and the plan has ".(isset($this->products[$key]) ? 'one' : 'no').' product called so.';
            }
        }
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

    /** @return array<string, int> how many days before the last one each product came that was not there from the start */
    public function arrivals(): array
    {
        return array_merge(...array_map(fn (array $wave): array => array_fill_keys($wave['products'], $wave['days_ago']), $this->waves));
    }

    /** @return array<string, mixed> what the card of the product said at first, where it has changed since */
    public function firstCard(string $product): array
    {
        return array_column($this->proposals['agreed'], 'was', 'product')[$product] ?? [];
    }

    /** Whether the shop sells the last pieces of the product in the story's last weeks. */
    public function runsOut(string $product): bool
    {
        return $this->products[$product]['ends'] !== null;
    }

    /** @return array{arrived: non-empty-list<string>, unlike: string, accidents: non-empty-list<array{string, string}>, repaired: non-empty-list<string>} */
    public function mishapsOf(string $product): array
    {
        return $this->mishaps[$this->products[$product]['category']];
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

    /**
     * Pieces of the product that a customer of the place takes on average.
     *
     * @param  list<string>  $offered  the products they choose from
     */
    public function piecesPerCustomer(string $product, string $place, array $offered): float
    {
        $all = array_sum(array_map(fn (string $other): int => $this->products[$other]['sells'][$place], $offered));
        $timesTaken = (1 + self::SECOND_PRODUCT / 100) * $this->products[$product]['sells'][$place] / $all;

        return $timesTaken * ($this->isSmallGift($product) ? 2 : 1 + self::TWO_PIECES / 100);
    }

    private function isSmallGift(string $product): bool
    {
        return $this->products[$product]['price'] <= self::SMALL_GIFT;
    }
}
